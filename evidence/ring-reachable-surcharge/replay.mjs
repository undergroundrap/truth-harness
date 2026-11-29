import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { ringQuery, witnessPacket } from "../ring-triple-projection/fixtures.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const suiteRaw = readFileSync(new URL("suite.json", import.meta.url));
const baseRaw = readFileSync(new URL("../ring-triple-projection/suite.json", import.meta.url));
const suite_sha256 = sha256(suiteRaw);
assert.equal(suite_sha256, "41e54503cac6129bd833a3b6b53bf2e19aed75b2925185b891845e26acac76e5");
const suite = JSON.parse(suiteRaw);
assert.equal(sha256(baseRaw), suite.base_suite_sha256);
const { cases: [problem] } = JSON.parse(baseRaw);
const options = { tripleProjection: true, reachableSurcharge: true };

function compare({ id, layer, arc, witness_change, expected }) {
  const graph = ringQuery(problem);
  graph.transitions[layer].push(arc);
  const paths = structuredClone(problem.upper_witness);
  if (witness_change) paths[witness_change.pair][witness_change.layer] = witness_change.position;
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, paths);
  const baselinePacket = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, baselinePacket);
  const unfiltered = replayCyclicOrderRouting(raw, witness, { tripleProjection: true });
  const filtered = replayCyclicOrderRouting(raw, witness, options);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.objective, expected.optimum);
  for (const verdict of [unfiltered, filtered]) {
    assert.equal(verdict.status, "accepted");
    assert.equal(verdict.query_sha256, frontier.query_sha256);
    assert.equal(verdict.triple_projection.required_distinct_deviating_labels, 2);
    assert.equal(verdict.joint_states_enumerated, 0);
    assert.equal(verdict.upper_bound, expected.optimum);
  }
  assert.equal(unfiltered.lower_bound, expected.unfiltered_lower);
  assert.equal(filtered.lower_bound, expected.reachable_lower);
  assert.equal(filtered.reachable_surcharge.excluded_deviation_arcs, expected.excluded);
  if (witness_change) {
    assert.equal(filtered.reachable_surcharge.label_minima[expected.cheap_label], expected.cheap_surcharge);
  }
  return {
    id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(baselinePacket),
    upper_witness_bytes: Buffer.byteLength(witness),
    frontier,
    unfiltered,
    filtered
  };
}

const cases = suite.cases.map(compare);
const graph = ringQuery(problem);
const paths = structuredClone(problem.upper_witness);
const tamper = problem.tampered_witness;
paths[tamper.pair][tamper.layer] = tamper.position;
const raw = JSON.stringify(graph);
const rejected_witness = replayCyclicOrderRouting(raw, witnessPacket(sha256(raw), paths), options);
assert.equal(rejected_witness.status, "rejected");
assert.deepEqual(rejected_witness.failure, tamper.expected_failure);

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, rejected_witness }, null, 2));
