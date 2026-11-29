import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayDisjointDagSpectrum } from "../../tools/disjoint-dag-cost-spectrum.mjs";
import { replayDisjointDagWitness } from "../../tools/disjoint-dag-witness.mjs";
import { prepareDisjointDagKernelInput } from "../../tools/disjoint-dag-kernel-input.mjs";
import { exhaustiveSpectrum } from "../disjoint-dag-cost-spectrum/oracle.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const frozen = read("suite.json");
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "50ef2a1d8b6e5e367271b45c245d62005ccbe88e93d4488df44ae2fb0cd5e19e");
const suite = JSON.parse(frozen);
const problem = suite.cases[0];
const { vertex_count, sources, targets, edges, paths, vertex_price, expected } = problem;
const query = { schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count, sources, targets, edges };
const queryRaw = read("query.json");
const witnessRaw = read("witness.json");
const priceRaw = read("price.json");
const wire = value => JSON.stringify(value) + "\n";
const digest = sha256(queryRaw);
const witness = { schema_version: "truth-harness.disjoint-dag-witness.v0",
  query_sha256: digest, cost: expected.optimum, paths };
const price = { schema_version: "truth-harness.disjoint-dag-single-price.v0", query_sha256: digest, ...vertex_price };
assert.equal(queryRaw, wire(query));
assert.equal(witnessRaw, wire(witness));
assert.equal(priceRaw, wire(price));

const prepared = prepareDisjointDagKernelInput(queryRaw, witnessRaw, priceRaw);
assert.equal(prepared.status, "prepared");
assert.equal(prepared.lower_bound, expected.optimum);
assert.equal(prepared.upper_bound, expected.optimum);
assert.equal(prepared.challenge_source, read("Challenge.lean"));
assert.equal(prepared.solution_source, read("Solution.lean"));
const recorded_kernel = JSON.parse(read("kernel-receipt.json"));
assert.equal(recorded_kernel.proof_checker_backed, true);
assert.equal(recorded_kernel.trust, "proved");
assert.equal(recorded_kernel.theorem, prepared.theorem);
assert.equal(recorded_kernel.challenge_sha256, prepared.challenge_sha256);
assert.equal(recorded_kernel.submitted_source_sha256, prepared.solution_sha256);
assert.deepEqual(recorded_kernel.kernels, ["lean", "nanoda"]);
const { challenge_source, solution_source, ...binding } = prepared;

const spectrum = replayDisjointDagSpectrum(queryRaw);
const route = replayDisjointDagWitness(queryRaw, witnessRaw);
assert.equal(spectrum.status, "accepted");
assert.equal(spectrum.objective, expected.optimum);
assert.equal(spectrum.optimal_count, expected.optimum_count);
assert.equal(spectrum.pair_count, expected.disjoint_count);
assert.equal(spectrum.certificate.independent[0][0], expected.unrestricted_minimum);
assert.equal(route.upper_bound, expected.optimum);
const oracle = exhaustiveSpectrum(query);
assert.deepEqual(spectrum.certificate.disjoint, oracle.disjoint);

const mutation = suite.controls.mutated_query_edge;
const edited = structuredClone(query);
edited.edges[mutation.index][2] = mutation.cost;
const editedRaw = wire(edited);
const changed_spectrum = replayDisjointDagSpectrum(editedRaw);
assert.equal(changed_spectrum.status, "accepted");
assert.equal(changed_spectrum.objective, mutation.new_optimum);

const edit = suite.controls.inflate_potential;
const tooHigh = structuredClone(price);
tooHigh.potentials[edit.label][edit.vertex] = edit.value;
const mutations = {
  changed_query_bytes: [editedRaw, witnessRaw, priceRaw, "valid_witness_required", "query_digest_mismatch"],
  changed_witness_cost: [queryRaw, wire({ ...witness, cost: mutation.new_optimum }), priceRaw,
    "valid_witness_required", "witness_cost"],
  above_true_lower_bound: [queryRaw, witnessRaw, wire(tooHigh), "priced_edge_bound"],
  colliding_paths: [queryRaw, wire({ ...witness, cost: "0", paths: suite.controls.colliding_paths }),
    priceRaw, "valid_witness_required", "witness_vertex_collision"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [q, w, p, condition, witnessCondition] = mutations[name];
  const result = prepareDisjointDagKernelInput(q, w, p);
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  if (witnessCondition) assert.equal(result.failure.witness.failure.condition, witnessCondition);
  return [name, result];
}));
const noncanonicalQuery = JSON.stringify(query, null, 2) + "\n";
const noncanonical = prepareDisjointDagKernelInput(noncanonicalQuery,
  wire({ ...witness, query_sha256: sha256(noncanonicalQuery) }), priceRaw);
assert.equal(noncanonical.status, "rejected");
assert.equal(noncanonical.failure.condition, "canonical_query_bytes_required");

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [
  { id: problem.id, binding, recorded_kernel, spectrum, route, oracle }
], changed_spectrum, rejections, noncanonical }, null, 2));
