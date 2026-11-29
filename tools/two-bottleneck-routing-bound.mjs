import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { planFixedRouting, replayFixedRouting } from "./fixed-routing-handoff.mjs";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const arc = z.number().int().min(0).max(4095);
const cost = z.string().regex(/^(?:0|-?[1-9][0-9]{0,131})$/u).nullable();
const certificateSchema = z.strictObject({
  schema_version: z.literal("truth-harness.two-bottleneck-routing-certificate.v0"),
  query_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  arc_indices: z.tuple([arc,arc]),
  pair_costs: z.array(z.tuple([cost,cost,cost,cost])).min(1).max(64),
});
const report = fields => ({
  schema_version: "truth-harness.two-bottleneck-routing-report.v0",
  scope: "fixed-pair-dag-two-unit-bottleneck-partition",
  proof_checker_backed: false,
  ...fields,
});
const showCost = value => value === null ? null : String(value);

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

function buildGraph(query, [first,second]) {
  const outgoing = Array.from({ length: query.vertex_count }, () => []);
  const indegree = Array(query.vertex_count).fill(0);
  for (const [index, [from,to,capacity,weight]] of query.arcs.entries()) {
    if (capacity === "0") continue;
    const bit = index === first ? 1 : index === second ? 2 : 0;
    outgoing[from].push({ to, bit, weight: BigInt(weight) });
    indegree[to]++;
  }
  // The fixed routing plan has already checked acyclicity of the original graph.
  const order = indegree.flatMap((degree, vertex) => degree === 0 ? [vertex] : []);
  for (let i = 0; i < order.length; i++) {
    for (const { to } of outgoing[order[i]]) {
      if (--indegree[to] === 0) order.push(to);
    }
  }
  return { outgoing, order };
}

function pairCosts({ outgoing, order }, source, target) {
  const labels = outgoing.map(() => [null,null,null,null]);
  labels[source][0] = 0n;
  for (const from of order) {
    for (const { to, bit, weight } of outgoing[from]) {
      for (const [mask, prior] of labels[from].entries()) {
        if (prior === null || (mask & bit) !== 0) continue;
        const next = mask | bit;
        const candidate = prior + weight;
        if (labels[to][next] === null || candidate < labels[to][next]) labels[to][next] = candidate;
      }
    }
  }
  return labels[target];
}

function branchBounds(profiles) {
  const baseline = profiles.reduce((sum, [neither]) => sum + (neither ?? 0n), 0n);
  const unavailable = profiles.filter(([neither]) => neither === null).length;
  const choices = [-1, ...profiles.keys()];
  let minimum = null;
  const bounds = choices.map(first => choices.map(second => {
    let total = baseline, missing = unavailable;
    // A pair owning both arcs requires the joint path state, not two single-arc costs.
    const owners = first === second ? [[first,3]] : [[first,1],[second,2]];
    for (const [row, mask] of owners) {
      if (row === -1) continue;
      const [neither] = profiles[row];
      const required = profiles[row][mask];
      if (required === null) return null;
      if (neither === null) missing--;
      total += required - (neither ?? 0n);
    }
    if (missing !== 0) return null;
    if (minimum === null || total < minimum) minimum = total;
    return String(total);
  }));
  return { bounds, minimum };
}

export function replayTwoBottleneckRouting(queryRaw, certificateRaw, witnessRaw) {
  const plan = planFixedRouting(queryRaw);
  const claim = plan.claim;
  if (plan.status !== "ready") return report({ status: plan.status, claim, error: plan.error });
  const certificate = readCertificate(certificateRaw);
  if (!certificate) return report({ status: "invalid", claim, error: "invalid_two_bottleneck_certificate" });
  const binding = { claim, certificate_sha256: createHash("sha256").update(certificateRaw).digest("hex") };
  const reject = failure => report({ status: "rejected", ...binding, failure });
  if (certificate.query_sha256 !== claim.query_sha256) return reject({ condition: "query_digest_mismatch" });
  const query = parseUniqueJson(queryRaw, { naturalNumbersOnly: true });
  const { arcs, source_vertices, target_vertices } = query;
  const { arc_indices, pair_costs } = certificate;
  if (arc_indices.some(index => index >= arcs.length) || pair_costs.length !== source_vertices.length) {
    return report({ status: "invalid", ...binding, error: "certificate_dimensions" });
  }
  if (arc_indices[0] === arc_indices[1]) return reject({ condition: "duplicate_bottleneck_arc", arc_index: arc_indices[0] });
  const nonUnit = arc_indices.find(index => arcs[index][2] !== "1");
  if (nonUnit !== undefined) return reject({ condition: "bottleneck_requires_unit_capacity", arc_index: nonUnit });

  const graph = buildGraph(query, arc_indices);
  const profiles = source_vertices.map((source, row) => pairCosts(graph, source, target_vertices[row]));
  const printedCosts = profiles.map(values => values.map(showCost));
  for (const [row, expected] of printedCosts.entries()) {
    if (expected.some((value, state) => value !== pair_costs[row][state])) {
      return reject({ condition: "pair_cost_mismatch", row, expected, submitted: pair_costs[row] });
    }
  }
  const { bounds, minimum } = branchBounds(profiles);
  const lower = { ...binding, arc_indices, pair_costs: printedCosts, owners: [null, ...source_vertices], branch_bounds: bounds };
  if (witnessRaw === undefined) {
    return minimum === null ? report({ status: "replayed", conclusion: "infeasible", ...lower })
      : report({ status: "replayed", conclusion: "lower-bound", ...lower, lower_bound: String(minimum) });
  }
  const upper_evidence = replayFixedRouting(queryRaw, { fixedWitness: witnessRaw });
  if (upper_evidence.status !== "replayed") {
    return report({ status: upper_evidence.status, ...lower, lower_bound: showCost(minimum), upper_evidence });
  }
  const upper_bound = upper_evidence.upper_bound;
  if (minimum === null || BigInt(upper_bound) < minimum) {
    return report({ status: "invalid", ...lower, upper_evidence, error: "inconsistent_bounds" });
  }
  const gap = BigInt(upper_bound) - minimum;
  return report({ status: "replayed", conclusion: gap === 0n ? "optimal" : "bounded", ...lower,
    lower_bound: String(minimum), upper_bound, gap: String(gap), upper_evidence, ...(gap === 0n && { objective: String(minimum) }) });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode,...args] = process.argv.slice(2);
  let result;
  if (!((mode === "lower" && args.length === 2) || (mode === "replay" && args.length === 3))
    || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: two-bottleneck-routing-bound.mjs lower <query> <certificate> OR replay <query> <certificate> <fixed-witness>" });
  } else {
    let inputs;
    try {
      inputs = await Promise.all(args.map(boundedInput));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
    if (inputs) result = replayTwoBottleneckRouting(...inputs);
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "replayed" ? 0 : result.status === "invalid" ? 2 : 1;
}
