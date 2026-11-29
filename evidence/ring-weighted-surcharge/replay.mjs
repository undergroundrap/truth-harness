import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayCyclicOrderRouting } from "../../tools/cyclic-order-routing-bound.mjs";
import { checkLayeredRoutingCertificate } from "../../tools/layered-routing-certificate.mjs";
import { frontierPacket } from "../cyclic-order-routing/frontier-packet.mjs";
import { ringQuery, witnessPacket } from "../ring-triple-projection/fixtures.mjs";
import { changedTripleMasks, compareAgainstCoverOracle } from "./oracle.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const frozen = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "598485e279f9626e215b33a4704ef9c3d82df00a54d0cd3f9009b930796e3764");
const suite = JSON.parse(frozen);
const pooledOptions = { tripleProjection: true, reachableSurcharge: true };
const weightedOptions = { tripleProjection: true, weightedSurcharge: true };

function compare(id, graph, paths, expected) {
  const raw = JSON.stringify(graph);
  const digest = sha256(raw);
  const witness = witnessPacket(digest, paths);
  const certificate = frontierPacket(graph, digest);
  const frontier = checkLayeredRoutingCertificate(raw, certificate);
  const pooled = replayCyclicOrderRouting(raw, witness, pooledOptions);
  const weighted = replayCyclicOrderRouting(raw, witness, weightedOptions);
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.objective, expected.optimum);
  for (const bound of [pooled, weighted]) {
    assert.equal(bound.status, "accepted");
    assert.equal(bound.query_sha256, frontier.query_sha256);
    assert.equal(bound.upper_bound, frontier.objective);
    assert.equal(bound.joint_states_enumerated, 0);
  }
  assert.equal(changedTripleMasks(weighted.source_order, weighted.target_order).length, expected.changed_triples);
  assert.equal(pooled.lower_bound, expected.pooled_lower);
  assert.equal(weighted.lower_bound, expected.weighted_lower);
  assert.equal(weighted.conclusion, "optimal");
  return {
    id,
    frontier_state_entries: frontier.frontier_sizes.reduce((sum, size) => sum + size, 0),
    frontier_certificate_bytes: Buffer.byteLength(certificate),
    upper_witness_bytes: Buffer.byteLength(witness),
    weighted_lower_certificate_bytes: 0,
    frontier, pooled, weighted
  };
}

const cases = suite.cases.map(problem => compare(problem.id, ringQuery(problem), problem.upper_witness, problem.expected));
const base = JSON.parse(readFileSync(new URL("../ring-triple-projection/suite.json", import.meta.url))).cases[0];
const prior = JSON.parse(readFileSync(new URL("../ring-reachable-surcharge/suite.json", import.meta.url)));
const usable = prior.cases.find(entry => entry.id === "usable-cheap-deviation");
const graph = ringQuery(base);
graph.transitions[usable.layer].push(usable.arc);
const usablePath = structuredClone(base.upper_witness);
const { pair, layer, position } = usable.witness_change;
usablePath[pair][layer] = position;
const continuation = compare(usable.id, graph, usablePath, {
  optimum: "20", pooled_lower: "18", weighted_lower: "20", changed_triples: 4
});

const tamper = suite.tampered_witness;
const original = suite.cases.find(problem => problem.id === tamper.case);
const badPaths = structuredClone(original.upper_witness);
badPaths[tamper.pair][tamper.layer] = tamper.position;
const raw = JSON.stringify(ringQuery(original));
const rejected_witness = replayCyclicOrderRouting(raw, witnessPacket(sha256(raw), badPaths), weightedOptions);
assert.equal(rejected_witness.status, "rejected");
assert.deepEqual(rejected_witness.failure, tamper.expected_failure);

const oracle = compareAgainstCoverOracle(suite.oracle);
console.log(JSON.stringify({ status: "replayed", suite_sha256, oracle, cases, continuation, rejected_witness }, null, 2));
