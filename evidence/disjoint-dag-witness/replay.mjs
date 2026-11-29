import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayDisjointDagSpectrum } from "../../tools/disjoint-dag-cost-spectrum.mjs";
import { findDisjointDagWitness, replayDisjointDagWitness } from "../../tools/disjoint-dag-witness.mjs";
import { exhaustiveSpectrum } from "../disjoint-dag-cost-spectrum/oracle.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url));
const frozen = read("suite.json");
const suite_sha256 = sha256(frozen);
assert.equal(suite_sha256, "040df0bcc39c745139bb96da8b183cf9e9f3085d281d48acc133189857de0af4");
const suite = JSON.parse(frozen);

function prepare({ vertex_count, sources, targets, edges, decoys }) {
  const optional = decoys ? Array.from({ length: decoys.count }, (_, index) => {
    const vertex = decoys.start + index;
    const cost = String(BigInt(decoys.base_cost) + BigInt(index));
    return [[sources[0], vertex, cost], [vertex, targets[0], "0"]];
  }).flat() : [];
  return {
    schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count, sources, targets,
    edges: [...edges, ...optional]
  };
}

function initialSpectrum(raw, optimum) {
  const score = replayDisjointDagSpectrum(raw, undefined, { atMost: optimum });
  assert.equal(score.status, "accepted");
  assert.equal(score.conclusion, "optimal");
  assert.equal(score.objective, optimum);
  return score;
}

function checkedWitness(raw, spectrumRaw, options, expectedPaths) {
  const search = findDisjointDagWitness(raw, spectrumRaw, options);
  assert.equal(search.status, "accepted", JSON.stringify(search));
  assert.equal(search.conclusion, "optimal");
  assert.deepEqual(search.witness.paths, expectedPaths);
  const witnessRaw = JSON.stringify(search.witness);
  const replay = replayDisjointDagWitness(raw, witnessRaw);
  assert.deepEqual(replay, search.verification);
  assert.equal(replay.status, "accepted");
  assert.equal(replay.upper_bound, search.lower_bound);
  return { search, replay, witness_bytes: Buffer.byteLength(witnessRaw) };
}

const prepared = suite.cases.map(prepare);
const cases = suite.cases.map(({ id, expected }, index) => {
  const graph = prepared[index];
  const raw = JSON.stringify(graph);
  const oracle = exhaustiveSpectrum(graph);
  const [cost, count] = oracle.disjoint[0];
  assert.equal(cost, expected.optimum);
  assert.equal(count, expected.optimum_count);
  assert.equal(oracle.disjoint.reduce((sum, [, ways]) => sum + BigInt(ways), 0n).toString(),
    expected.total_disjoint_pairs);
  const spectrum = initialSpectrum(raw, expected.optimum);
  assert.equal(spectrum.optimal_count, expected.optimum_count);
  const collisionsAtOptimum = oracle.first_collision.map(([vertex, row]) =>
    [vertex, row.filter(([cost]) => BigInt(cost) <= BigInt(expected.optimum))]).filter(([, row]) => row.length);
  assert.deepEqual(spectrum.certificate.first_collision, collisionsAtOptimum);
  const spectrumRaw = JSON.stringify(spectrum.certificate);
  const common = { maxProbes: expected.probe_limit };
  const grouped = checkedWitness(raw, spectrumRaw, common, expected.paths);
  const individual = checkedWitness(raw, spectrumRaw, { ...common, strategy: "individual" }, expected.paths);
  assert.equal(grouped.search.work.probes < individual.search.work.probes, expected.grouped_uses_fewer_probes);
  assert.deepEqual(grouped.search.witness, individual.search.witness);
  return { id, edges: graph.edges.length, independent_oracle: oracle, spectrum, grouped, individual };
});

const priorBytes = read(suite.controls.stationary_source);
assert.equal(sha256(priorBytes), "9d12c3e9ec95d2e9c01b72fb8be7cd02c4e745f299b1b3a0dc06db535c26aed3");
const stationary = JSON.parse(priorBytes).cases.find(problem => problem.id === suite.controls.stationary_case);
const stationaryRaw = JSON.stringify(prepare(stationary));
const stationarySpectrumRaw = JSON.stringify(initialSpectrum(stationaryRaw, stationary.expected.optimum).certificate);
const stationary_result = checkedWitness(stationaryRaw, stationarySpectrumRaw, {}, suite.controls.stationary_expected_paths);
const raw = JSON.stringify(prepared[0]);
const spectrumRaw = JSON.stringify(cases[0].spectrum.certificate);
const limited = findDisjointDagWitness(raw, spectrumRaw, { maxProbes: suite.controls.one_probe_limit });
assert.equal(limited.status, "limited");
assert.equal(limited.reason, "probe_budget");
assert.equal(limited.lower_bound, suite.cases[0].expected.optimum);
assert.equal(limited.witness, undefined);

const packet = cases[0].grouped.search.witness;
const bad = {
  wrong_query_digest: [{ ...packet, query_sha256: "0".repeat(64) }, "query_digest_mismatch"],
  false_cost: [{ ...packet, cost: "-4" }, "witness_cost"],
  colliding_paths: [{ ...packet, paths: suite.controls.greedy_cheapest_collides }, "witness_vertex_collision"],
  missing_arc: [{ ...packet, paths: [[0, 4, 5, 28], packet.paths[1]] }, "witness_arc_missing"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(id => {
  if (id === "wrong_spectrum") {
    const checked = findDisjointDagWitness(raw, stationarySpectrumRaw);
    assert.equal(checked.status, "rejected");
    assert.equal(checked.failure.spectrum_failure.condition, "query_digest_mismatch");
    return [id, checked];
  }
  const [witness, condition] = bad[id];
  const checked = replayDisjointDagWitness(raw, JSON.stringify(witness));
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, condition);
  return [id, checked];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases, stationary_result, limited, rejections }, null, 2));
