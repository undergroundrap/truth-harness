import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { planFixedRouting, replayFixedRouting } from "./fixed-routing-handoff.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

// A path can sum up to 1,023 signed 128-digit input costs.
const cost = z.string().regex(/^(?:0|-?[1-9][0-9]{0,131})$/u).nullable();
const certificateSchema = z.strictObject({
  schema_version: z.literal("truth-harness.bottleneck-routing-certificate.v0"),
  query_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  arc_index: z.number().int().min(0).max(4095),
  pair_costs: z.array(z.tuple([cost,cost])).min(1).max(64),
});
const report = fields => ({
  schema_version: "truth-harness.bottleneck-routing-report.v0",
  scope: "fixed-pair-dag-unit-bottleneck-partition",
  proof_checker_backed: false,
  ...fields,
});

function readCertificate(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 65536) return null;
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).some(key => !Object.hasOwn(certificateSchema.shape, key))) return null;
    const parsed = certificateSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function feasibleGraph(query) {
  const outgoing = Array.from({ length: query.vertex_count }, () => []);
  const indegree = Array(query.vertex_count).fill(0);
  for (const [index, [from,to,capacity,weight]] of query.arcs.entries()) {
    if (capacity === "0") continue;
    outgoing[from].push({ to, index, weight: BigInt(weight) });
    indegree[to]++;
  }
  const order = indegree.flatMap((degree, vertex) => degree === 0 ? [vertex] : []);
  for (let i = 0; i < order.length; i++) {
    for (const { to } of outgoing[order[i]]) {
      if (--indegree[to] === 0) order.push(to);
    }
  }
  return { outgoing, order };
}

function relax(labels, to, before, weight) {
  if (before === null) return;
  const candidate = before + weight;
  if (labels[to] === null || candidate < labels[to]) labels[to] = candidate;
}

function pairCosts({ outgoing, order }, source, target, bottleneck) {
  const avoid = outgoing.map(() => null);
  const through = outgoing.map(() => null);
  avoid[source] = 0n;
  for (const from of order) {
    for (const { to, index, weight } of outgoing[from]) {
      if (index === bottleneck) relax(through, to, avoid[from], weight);
      else {
        relax(avoid, to, avoid[from], weight);
        relax(through, to, through[from], weight);
      }
    }
  }
  return [avoid[target], through[target]];
}

export function replayBottleneckRouting(queryRaw, certificateRaw, witnessRaw) {
  const plan = planFixedRouting(queryRaw);
  const claim = plan.claim;
  if (plan.status !== "ready") return report({ status: plan.status, claim, error: plan.error });
  const certificate = readCertificate(certificateRaw);
  if (!certificate) return report({ status: "invalid", claim, error: "invalid_bottleneck_certificate" });
  const binding = { claim, certificate_sha256: createHash("sha256").update(certificateRaw).digest("hex") };
  const reject = failure => report({ status: "rejected", ...binding, failure });
  if (certificate.query_sha256 !== claim.query_sha256) return reject({ condition: "query_digest_mismatch" });
  const query = parseUniqueJson(queryRaw, { naturalNumbersOnly: true });
  const { arcs, source_vertices, target_vertices } = query;
  const { arc_index, pair_costs } = certificate;
  if (arc_index >= arcs.length || pair_costs.length !== source_vertices.length) {
    return report({ status: "invalid", ...binding, error: "certificate_dimensions" });
  }
  if (arcs[arc_index][2] !== "1") return reject({ condition: "bottleneck_requires_unit_capacity", arc_index });
  const graph = feasibleGraph(query);
  const profiles = source_vertices.map((source, row) => pairCosts(graph, source, target_vertices[row], arc_index));
  const show = n => n === null ? null : String(n);
  const printedCosts = profiles.map(profile => profile.map(show));
  for (const [row, [avoid,through]] of printedCosts.entries()) {
    if (avoid !== pair_costs[row][0] || through !== pair_costs[row][1]) {
      return reject({ condition: "pair_cost_mismatch", row, expected: [avoid,through], submitted: pair_costs[row] });
    }
  }
  let best = null;
  const branches = [null, ...source_vertices].map((source, index) => {
    const costs = profiles.map(([avoid,through], row) => row === index - 1 ? through : avoid);
    if (costs.includes(null)) return { source, lower_bound: null };
    const bound = costs.reduce((sum, next) => sum + next, 0n);
    if (best === null || bound < best) best = bound;
    return { source, lower_bound: String(bound) };
  });
  const lower = { ...binding, arc_index, pair_costs: printedCosts, branches };
  if (witnessRaw === undefined) {
    return best === null ? report({ status: "replayed", conclusion: "infeasible", ...lower })
      : report({ status: "replayed", conclusion: "lower-bound", ...lower, lower_bound: String(best) });
  }
  const upper_evidence = replayFixedRouting(queryRaw, { fixedWitness: witnessRaw });
  if (upper_evidence.status !== "replayed") {
    return report({ status: upper_evidence.status, ...lower, lower_bound: show(best), upper_evidence });
  }
  const upper_bound = upper_evidence.upper_bound;
  if (best === null || BigInt(upper_bound) < best) {
    return report({ status: "invalid", ...lower, upper_evidence, error: "inconsistent_bounds" });
  }
  const gap = BigInt(upper_bound) - best;
  return report({ status: "replayed", conclusion: gap === 0n ? "optimal" : "bounded", ...lower,
    lower_bound: String(best), upper_bound, gap: String(gap), upper_evidence, ...(gap === 0n && { objective: String(best) }) });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode,...args] = process.argv.slice(2);
  let result;
  if (!((mode === "lower" && args.length === 2) || (mode === "replay" && args.length === 3))
    || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: bottleneck-routing-bound.mjs lower <query> <certificate> OR replay <query> <certificate> <fixed-witness>" });
  } else {
    let inputs;
    try {
      inputs = await Promise.all(args.map(boundedInput));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
    if (inputs) result = replayBottleneckRouting(...inputs);
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "replayed" ? 0 : result.status === "invalid" ? 2 : 1;
}
