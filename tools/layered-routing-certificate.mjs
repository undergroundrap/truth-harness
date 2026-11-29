import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const maxBytes = 65536;
const maxLayers = 32;
const maxWidth = 6;
const maxPairs = 4;
const maxStates = 360; // 6 * 5 * 4 * 3
const position = z.number().int().min(0).max(maxWidth - 1);
const tuple = z.array(position).min(1).max(maxPairs);
const decimal = digits => z.string().max(digits).regex(/^(?:0|-?[1-9][0-9]*)$/u);
const querySchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-query.v0"),
  widths: z.array(z.number().int().min(1).max(maxWidth)).min(2).max(maxLayers),
  sources: tuple,
  targets: tuple,
  transitions: z.array(z.array(z.tuple([position, position, decimal(128)])).max(maxWidth ** 2)).max(maxLayers - 1)
});
const certificateSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-certificate.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  frontiers: z.array(z.array(z.tuple([tuple, decimal(132)])).max(maxStates)).max(maxLayers)
});

const digest = raw => createHash("sha256").update(raw).digest("hex");
const stateKey = vertices => vertices.join(",");
const report = fields => ({
  schema_version: "truth-harness.layered-routing-certificate-report.v0",
  scope: "bounded-adjacent-layer-fixed-pair-vertex-disjoint-routing",
  proof_checker_backed: false,
  ...fields
});

export function readLayeredRoutingInput(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxBytes) return;
  try {
    const parsed = schema.safeParse(parseUniqueJson(raw, { naturalNumbersOnly: true }));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function advance(frontier, outgoing) {
  const next = new Map();
  const destinations = [];
  for (const [state, prefixCost] of frontier) {
    const vertices = state.split(",").map(Number);
    function extend(pair, used, total) {
      if (pair === vertices.length) {
        const key = stateKey(destinations);
        const prior = next.get(key);
        if (prior === undefined || total < prior) next.set(key, total);
        return;
      }
      for (const [to, cost] of outgoing[vertices[pair]]) {
        const bit = 1 << to;
        if (used & bit) continue;
        destinations.push(to);
        extend(pair + 1, used | bit, total + cost);
        destinations.pop();
      }
    }
    extend(0, 0, prefixCost);
  }
  return next;
}

export function parseLayeredRoutingQuery(queryRaw) {
  const query = readLayeredRoutingInput(queryRaw, querySchema);
  if (!query) return { error: "invalid_query_shape" };
  const { widths, sources, targets, transitions } = query;
  const validTerminals = (vertices, width) =>
    vertices.every(vertex => vertex < width) && new Set(vertices).size === vertices.length;
  if (sources.length !== targets.length || transitions.length !== widths.length - 1
    || !validTerminals(sources, widths[0]) || !validTerminals(targets, widths.at(-1))) {
    return { error: "invalid_layer_dimensions" };
  }

  const outgoing = [];
  for (const [layer, arcs] of transitions.entries()) {
    const rows = Array.from({ length: widths[layer] }, () => []);
    const seen = new Set();
    for (const [from, to, cost] of arcs) {
      const key = stateKey([from, to]);
      if (from >= widths[layer] || to >= widths[layer + 1] || seen.has(key)) {
        return { error: "invalid_transition", layer, from, to };
      }
      seen.add(key);
      rows[from].push([to, BigInt(cost)]);
    }
    outgoing.push(rows);
  }

  return { query, outgoing, query_sha256: digest(queryRaw) };
}

export function checkLayeredRoutingCertificate(queryRaw, certificateRaw) {
  const parsed = parseLayeredRoutingQuery(queryRaw);
  if (parsed.error) return report({ status: "invalid", ...parsed });
  const { query: { widths, sources, targets }, outgoing, query_sha256 } = parsed;
  const certificate = readLayeredRoutingInput(certificateRaw, certificateSchema);
  if (!certificate) return report({ status: "invalid", error: "invalid_certificate_shape" });
  const context = { query_sha256, certificate_sha256: digest(certificateRaw) };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (certificate.query_sha256 !== context.query_sha256) {
    return reject({ condition: "query_digest_mismatch" });
  }
  if (certificate.frontiers.length !== widths.length) return reject({ condition: "frontier_count" });

  let expected = new Map([[stateKey(sources), 0n]]);
  for (const [layer, frontier] of certificate.frontiers.entries()) {
    const seen = new Set();
    for (const [vertices, cost] of frontier) {
      const key = stateKey(vertices);
      if (seen.has(key)) return reject({ condition: "duplicate_frontier_state", layer, vertices });
      const exact = expected.get(key);
      if (exact === undefined || exact !== BigInt(cost)) {
        return reject({ condition: "frontier_entry", layer, vertices, expected_cost: exact?.toString() ?? null });
      }
      seen.add(key);
    }
    if (seen.size !== expected.size) {
      return reject({ condition: "incomplete_frontier", layer, expected_count: expected.size });
    }
    if (layer < outgoing.length) expected = advance(expected, outgoing[layer]);
  }
  const objective = expected.get(stateKey(targets));
  return report({
    status: "accepted",
    ...context,
    frontier_sizes: certificate.frontiers.map(frontier => frontier.length),
    conclusion: objective === undefined ? "infeasible" : "optimal",
    ...(objective === undefined ? {} : { objective: String(objective), lower_bound: String(objective) })
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  let result;
  const args = process.argv.slice(2);
  if (args.length !== 2 || args.some(arg => arg.startsWith("--")) || args.every(arg => arg === "-")) {
    result = report({ status: "invalid", error: "Usage: layered-routing-certificate.mjs <query.json|-> <certificate.json|->" });
  } else {
    try {
      result = checkLayeredRoutingCertificate(await boundedInput(args[0]), await boundedInput(args[1]));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "rejected" ? 1 : 2;
}
