import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagVertexIndex, dagVertexLimit, inspectDisjointDagQuery, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { replayDisjointDagWitness } from "./disjoint-dag-witness.mjs";

const queryModel = new URL("../docs/examples/lean-disjoint-dag-kernel-input/Model.lean", import.meta.url);
const signedCost = z.string().max(132).regex(/^(?:0|-?[1-9][0-9]*)$/u);
const distanceRow = z.array(signedCost).min(1).max(dagVertexLimit);
const priceSchema = z.strictObject({
  schema_version: z.literal("truth-harness.disjoint-dag-single-price.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  vertex: dagVertexIndex,
  amount: z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u),
  potentials: z.tuple([distanceRow, distanceRow])
});
const report = fields => ({
  schema_version: "truth-harness.disjoint-dag-kernel-input-report.v0",
  scope: "preparation-of-a-canonical-graph-and-path-optimum-claim",
  ...fields
});
const sha256 = raw => createHash("sha256").update(raw).digest("hex");

function checkPrice(query, price) {
  if (price.vertex >= query.vertex_count || price.potentials.some(row => row.length !== query.vertex_count)) {
    return { failure: { condition: "price_dimensions" } };
  }
  const fee = BigInt(price.amount);
  const distances = price.potentials.map(row => row.map(BigInt));
  for (const [label, row] of distances.entries()) {
    const source = query.sources[label];
    if (row[source] !== 0n) return { failure: { condition: "potential_source_zero", label, source } };
    for (const [origin, destination, rawCost] of query.edges) {
      const adjusted = BigInt(rawCost) + (destination === price.vertex ? fee : 0n);
      if (row[destination] > row[origin] + adjusted) {
        return { failure: { condition: "priced_edge_bound", label, origin, destination } };
      }
    }
  }
  return { lower: distances[0][query.targets[0]] + distances[1][query.targets[1]] - fee };
}

const leanList = entries => `[${entries.join(", ")}]`;
const leanInt = value => value.startsWith("-") ? `(${value})` : value;

function renderGroundProof({ query, witness, qRaw, wRaw, price }) {
  const inputDecl = [
    `def canonicalDagQueryText : String := ${JSON.stringify(qRaw)}`,
    `def canonicalDagWitnessText : String := ${JSON.stringify(wRaw)}`,
    `def canonicalDagClaimCost : Int := ${leanInt(witness.cost)}`
  ].join("\n");

  const theorem = `set_option maxRecDepth 8192 in
set_option maxHeartbeats 1000000 in
theorem dag_wire_optimum :
    ∃ query witness, dagJsonQuery query = canonicalDagQueryText ∧
      dagJsonWitness witness = canonicalDagWitnessText ∧ witness.cost = canonicalDagClaimCost ∧
      DagWireOptimal query witness := by`;

  const [left, right] = price.potentials;
  const arcs = query.edges.map(([origin, destination, cost]) => `⟨${origin}, ${destination}, ${leanInt(cost)}⟩`);
  const graphFields = [query.vertex_count, ...query.sources, ...query.targets, leanList(arcs)];
  const witnessFields = [JSON.stringify(witness.query_sha256), leanInt(witness.cost), ...witness.paths.map(leanList)];
  const decoded = [
    "private def decodedDagQuery : DagWireQuery :=",
    `  ⟨${graphFields.join(", ")}⟩`,
    "private def decodedDagWitness : DagWireWitness :=",
    `  ⟨${witnessFields.join(", ")}⟩`,
    `private def dagLeftDistances (vertex : Nat) : Int := (${leanList(left.map(leanInt))} : List Int)[vertex]?.getD 0`,
    `private def dagRightDistances (vertex : Nat) : Int := (${leanList(right.map(leanInt))} : List Int)[vertex]?.getD 0`,
    `private def dagPricedVertex : Nat := ${price.vertex}`,
    `private def dagVertexPrice : Int := ${leanInt(price.amount)}`
  ].join("\n");

  const solution = `  refine ⟨decodedDagQuery, decodedDagWitness, by decide, by decide, by decide, ?_⟩
  constructor
  · let leftCost := (dagWireCost decodedDagQuery.edges decodedDagWitness.path0).getD 0
    let rightCost := (dagWireCost decodedDagQuery.edges decodedDagWitness.path1).getD 0
    refine ⟨leftCost, rightCost, ?_, ?_, by decide, by decide⟩
    · exact dag_wire_cost_sound decodedDagQuery.edges decodedDagWitness.path0 leftCost (by decide)
    · exact dag_wire_cost_sound decodedDagQuery.edges decodedDagWitness.path1 rightCost (by decide)
  · intro left right leftCost rightCost leftPath rightPath disjoint
    have costEq : decodedDagWitness.cost = dagLeftDistances decodedDagQuery.target0 +
        dagRightDistances decodedDagQuery.target1 - dagVertexPrice := by decide
    rw [costEq]
    apply dag_wire_priced_lower_bound decodedDagQuery dagPricedVertex dagVertexPrice
      dagLeftDistances dagRightDistances (by decide) (by decide) (by decide)
      (dag_wire_edge_check_sound decodedDagQuery dagPricedVertex dagVertexPrice dagLeftDistances (by decide))
      (dag_wire_edge_check_sound decodedDagQuery dagPricedVertex dagVertexPrice dagRightDistances (by decide))
      left right leftCost rightCost leftPath rightPath disjoint`;
  return { inputDecl, theorem, decoded, solution };
}

export function prepareDisjointDagKernelInput(queryRaw, witnessRaw, priceRaw) {
  const witnessCheck = replayDisjointDagWitness(queryRaw, witnessRaw);
  if (witnessCheck.status !== "accepted") {
    return report({ status: "rejected", failure: { condition: "valid_witness_required", witness: witnessCheck } });
  }
  const { query, query_sha256 } = inspectDisjointDagQuery(queryRaw);
  const witness = JSON.parse(witnessRaw);
  const { schema_version, cost, paths } = witness;
  const witness_sha256 = witnessCheck.witness_sha256;
  const context = { query_sha256, witness_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  const queryCanonical = JSON.stringify(query) + "\n";
  const witnessCanonical = JSON.stringify({ schema_version, query_sha256, cost, paths }) + "\n";
  if (queryRaw !== queryCanonical) return reject({ condition: "canonical_query_bytes_required" });
  if (witnessRaw !== witnessCanonical) return reject({ condition: "canonical_witness_bytes_required" });

  const price = readDagReplayPacket(priceRaw, priceSchema);
  if (!price) return reject({ condition: "invalid_price_shape" });
  context.price_sha256 = sha256(priceRaw);
  if (price.query_sha256 !== query_sha256) return reject({ condition: "price_query_digest_mismatch" });
  const checked = checkPrice(query, price);
  if (checked.failure) return reject(checked.failure);
  const lower_bound = String(checked.lower);
  const upper_bound = witnessCheck.upper_bound;
  if (checked.lower > BigInt(upper_bound)) return reject({ condition: "inconsistent_optimum_bounds" });
  if (lower_bound !== upper_bound) return report({ status: "bounded", ...context, lower_bound, upper_bound });

  const model = readFileSync(queryModel, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const parts = renderGroundProof({ query, witness, qRaw: queryRaw, wRaw: witnessRaw, price });
  const prefix = model + "\n\n" + parts.inputDecl + "\n\n";
  const challenge_source = prefix + parts.theorem + "\n  sorry\n";
  const solution_source = prefix + parts.decoded + "\n\n" + parts.theorem + "\n" + parts.solution + "\n";
  return report({ status: "prepared", ...context, theorem: "dag_wire_optimum", lower_bound, upper_bound,
    challenge_sha256: sha256(challenge_source), solution_sha256: sha256(solution_source),
    challenge_source, solution_source });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 3 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: disjoint-dag-kernel-input.mjs <canonical-query.json> <canonical-witness.json> <price.json>" });
  } else {
    try {
      const [query, witness, price] = await Promise.all(args.map(input => boundedInput(input)));
      result = prepareDisjointDagKernelInput(query, witness, price);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { prepared: 0, rejected: 1, invalid: 2, bounded: 3 }[result.status];
}
