import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { planCapacitatedRouting, replayCapacitatedRouting } from "./capacitated-routing-handoff.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const witnessSchema = z.strictObject({
  schema_version: z.literal("truth-harness.fixed-routing-witness.v0"),
  query_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  paths: z.array(z.array(z.number().int().min(0).max(4095)).min(1).max(1023)).min(1).max(64),
});
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.fixed-routing-report.v0",
  scope: "fixed-pair-routing-bounds-on-a-dag",
  proof_checker_backed: false,
  ...fields,
});

function prepare(queryRaw) {
  const original = planCapacitatedRouting(queryRaw);
  if (original.status === "invalid") {
    return { failure: report({ status: "invalid", error: original.error, query_sha256: original.query_sha256 }) };
  }
  // The existing parser validates the fixed query before reporting the scope boundary.
  if (original.error !== "fixed_pairs_require_source_identity") {
    return { failure: report({ status: "inapplicable", error: "expected_fixed_pairs", query_sha256: original.query_sha256 }) };
  }
  const query = parseUniqueJson(queryRaw, { naturalNumbersOnly: true });
  const relaxationRaw = JSON.stringify({ ...query, pairing: "interchangeable" });
  const relaxed = planCapacitatedRouting(relaxationRaw);
  const claim = { kind: "fixed-pair-minimum-cost", query_sha256: original.query_sha256 };
  if (relaxed.status !== "ready") {
    return { failure: report({ status: relaxed.status, claim, error: relaxed.error }) };
  }
  const relaxation = { kind: "interchangeable-minimum-cost", query_sha256: relaxed.query_sha256 };
  return { query, relaxationRaw, claim, relaxation };
}

export function planFixedRouting(queryRaw) {
  const { failure, claim, relaxation, relaxationRaw } = prepare(queryRaw);
  return failure ?? report({ status: "ready", claim,
    lower_bound_input: { claim: relaxation, query_json: relaxationRaw },
    upper_bound_input: { claim, witness_schema: "truth-harness.fixed-routing-witness.v0" },
  });
}

function readWitness(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 65536) return null;
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).some(key => !Object.hasOwn(witnessSchema.shape, key))) return null;
    const parsed = witnessSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function checkFixedPaths(query, claim, witnessRaw) {
  const witness = readWitness(witnessRaw);
  if (!witness) return { status: "invalid", error: "invalid_fixed_witness" };
  const binding = { query_sha256: claim.query_sha256, witness_sha256: sha(witnessRaw) };
  const reject = failure => ({ status: "rejected", ...binding, failure });
  if (witness.query_sha256 !== claim.query_sha256) return reject({ condition: "query_digest_mismatch" });
  const { arcs, source_vertices, target_vertices, vertex_count } = query;
  const { paths } = witness;
  if (paths.length !== source_vertices.length || paths.some(path => path.length >= vertex_count)) {
    return { status: "invalid", ...binding, error: "witness_dimensions" };
  }
  const usage = Array(arcs.length).fill(0n);
  let total = 0n;
  for (const [row, path] of paths.entries()) {
    let vertex = source_vertices[row];
    for (const arc_index of path) {
      const arc = arcs[arc_index];
      if (!arc || arc[0] !== vertex) return reject({ condition: "path_continuity", row, arc_index, vertex });
      const [,to,capacity,cost] = arc;
      if (++usage[arc_index] > BigInt(capacity)) return reject({ condition: "capacity", row, arc_index, capacity });
      vertex = to;
      total += BigInt(cost);
    }
    if (vertex !== target_vertices[row]) {
      return reject({ condition: "fixed_destination", row, target: vertex, expected: target_vertices[row] });
    }
  }
  return { status: "accepted", ...binding, cost: String(total) };
}

export function replayFixedRouting(queryRaw, { relaxationCertificate, fixedWitness }) {
  const { failure, query, claim, relaxation, relaxationRaw } = prepare(queryRaw);
  if (failure) return failure;
  const context = { claim };
  if (relaxationCertificate === undefined && fixedWitness === undefined) {
    return report({ status: "invalid", ...context, error: "missing_evidence" });
  }
  const lower = relaxationCertificate === undefined ? undefined : replayCapacitatedRouting(relaxationRaw, relaxationCertificate);
  const upper = fixedWitness === undefined ? undefined : checkFixedPaths(query, claim, fixedWitness);
  const dependencies = {
    ...(lower && { lower_evidence: { claim: relaxation, receipt: lower } }),
    ...(upper && { upper_evidence: { claim, receipt: upper } }),
  };
  if ((lower && lower.status !== "replayed") || (upper && upper.status !== "accepted")) {
    const status = [lower, upper].some(receipt => receipt?.status === "invalid") ? "invalid" : "rejected";
    return report({ status, ...context, ...dependencies });
  }
  const lower_bound = lower?.objective;
  const upper_bound = upper?.cost;
  if (lower_bound === undefined) return report({ status: "replayed", conclusion: "upper-bound", ...context, ...dependencies, upper_bound });
  if (upper_bound === undefined) return report({ status: "replayed", conclusion: "lower-bound", ...context, ...dependencies, lower_bound });
  const gap = BigInt(upper_bound) - BigInt(lower_bound);
  if (gap < 0n) return report({ status: "invalid", ...context, ...dependencies, error: "inconsistent_bounds" });
  return report({ status: "replayed", conclusion: gap === 0n ? "optimal" : "bounded", ...context, ...dependencies,
    lower_bound, upper_bound, gap: String(gap), ...(gap === 0n && { objective: lower_bound }),
  });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode,...args] = process.argv.slice(2);
  const lengths = new Map([["plan", 1], ["lower", 2], ["upper", 2], ["replay", 3]]);
  let result;
  if (args.length !== lengths.get(mode) || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: fixed-routing-handoff.mjs plan <query> OR lower <query> <relaxation-certificate> OR upper <query> <fixed-witness> OR replay <query> <relaxation-certificate> <fixed-witness>" });
  } else {
    let inputs;
    try {
      inputs = await Promise.all(args.map(boundedInput));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
    if (inputs) {
      const [query, first, second] = inputs;
      result = mode === "plan" ? planFixedRouting(query) : replayFixedRouting(query, {
        relaxationCertificate: mode === "upper" ? undefined : first,
        fixedWitness: mode === "upper" ? first : second,
      });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = ["ready", "replayed"].includes(result.status) ? 0 : result.status === "invalid" ? 2 : 1;
}
