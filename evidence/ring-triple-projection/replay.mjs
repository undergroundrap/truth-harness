import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "f99b2b222cd981b63d60feb11acc854ae41d955fb04bcce08421e7905380a14e");
const { cases: [problem] } = JSON.parse(frozen);
const { width, sources, targets, ordinary_costs, deviations, unreachable_deviation, expected } = problem;
const spots = Array.from({ length: width }, (_, position) => position);
const query = {
  schema_version: "truth-harness.layered-routing-query.v0",
  widths: Array(ordinary_costs.length + 1).fill(width),
  sources,
  targets,
  transitions: ordinary_costs.map(cost => spots.flatMap(from => [[from, from, cost], [from, (from + 1) % width, cost]]))
};
for (const { layer, arc } of deviations) query.transitions[layer].push(arc);

function witnessPacket(query_sha256, paths) {
  return JSON.stringify({ schema_version: "truth-harness.layered-routing-witness.v0", query_sha256, paths });
}

function compare(graph) {
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, problem.upper_witness);
  const certificate = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, certificate);
  const one_surcharge = replayCyclicOrderRouting(raw, witness);
  const triple_projection = replayCyclicOrderRouting(raw, witness, { tripleProjection: true });
  assert.equal(frontier.status, "accepted");
  for (const bound of [one_surcharge, triple_projection]) {
    assert.equal(bound.status, "accepted");
    assert.equal(bound.query_sha256, frontier.query_sha256);
    assert.equal(bound.cost_floor, expected.cost_floor);
    assert.equal(bound.upper_bound, frontier.objective);
    assert.equal(bound.joint_states_enumerated, 0);
  }
  assert.equal(frontier.objective, expected.optimum);
  assert.equal(triple_projection.triple_projection.required_distinct_deviating_labels, expected.distinct_deviating_labels);
  const [anchor, ...rest] = one_surcharge.source_order;
  assert.deepEqual(one_surcharge.target_order, [anchor, ...rest.reverse()]);
  return {
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    peak_layer_states: Math.max(...frontier.frontier_sizes),
    frontier_certificate_bytes: Buffer.byteLength(certificate),
    upper_witness_bytes: Buffer.byteLength(witness),
    projection_lower_certificate_bytes: 0,
    frontier, one_surcharge, triple_projection
  };
}

const primary = compare(query);
assert.equal(primary.one_surcharge.conclusion, "bounded");
assert.equal(primary.one_surcharge.lower_bound, expected.one_surcharge_lower);
assert.equal(primary.triple_projection.conclusion, "optimal");
assert.equal(primary.triple_projection.lower_bound, expected.triple_projection_lower);
assert.equal(primary.triple_projection.objective, expected.optimum);

const { layer, arc } = unreachable_deviation;
assert.equal(layer, 0);
assert(!sources.includes(arc[0]));
const augmented = structuredClone(query);
augmented.transitions[layer].push(arc);
const cheapDeviation = compare(augmented);
assert.equal(cheapDeviation.one_surcharge.lower_bound, expected.unreachable_one_surcharge_lower);
assert.equal(cheapDeviation.triple_projection.conclusion, "bounded");
assert.equal(cheapDeviation.triple_projection.lower_bound, expected.unreachable_triple_projection_lower);

const altered = structuredClone(problem.upper_witness);
const tamper = problem.tampered_witness;
altered[tamper.pair][tamper.layer] = tamper.position;
const raw = JSON.stringify(query);
const tamperedWitness = replayCyclicOrderRouting(raw, witnessPacket(sha256(raw), altered), { tripleProjection: true });
assert.equal(tamperedWitness.status, "rejected");
assert.deepEqual(tamperedWitness.failure, tamper.expected_failure);

console.log(JSON.stringify({
  case: problem.id,
  status: "replayed",
  suite_sha256,
  primary,
  unreachable_deviation: cheapDeviation,
  tampered_witness: tamperedWitness
}, null, 2));
