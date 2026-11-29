import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteLanguageSeries } from "../../tools/three-route-language-series.mjs";
import { inspectRegularWireOptimumInputs } from "../../tools/three-route-language-optimum.mjs";
import { prepareGraphOptimum } from "../three-route-language-graph-proof/prepare-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = packet => JSON.stringify(packet) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const suites = ["suite.json", "wide-suite.json"].map(file => ({ ...json(file), sha256: hash(read(file)) }));
assert.deepEqual(suites.map(suite => suite.sha256), [
  "da21b847e98160d3b231392e6e45f8977b96eb89a625cc840a88766958922c14",
  "36d3d8a14cac53e19e7bb856b7dd8773cc9564e6d09894689c0486a19f0b6c39"
]);

const local = {
  "10": [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]],
  "01": [[0, 3, 5, 9], [1, 10], [2, 6, 7, 11]],
  "001": [[0, 3, 5, 9], [1, 4, 7, 10], [2, 11]]
};
const cases = suites.flatMap(suite => {
  const { alphabet, automata, bridge_positions, cuts, physical_seed } = suite;
  const base = json("../../" + physical_seed);
  return suite.cases.map(({ id, labels, expected_optimum, expected_optimum_count, expected_patterns }) => {
    const edits = new Map(bridge_positions.map(([u, v], index) => [u + ":" + v, labels[index]]));
    const edges = base.edges.map(([u, v, fee, mask, symbol]) => [u, v, fee, mask, edits.get(u + ":" + v) ?? symbol]);
    const query = { ...base, alphabet, automata, edges };
    const raw = canonical(query);
    const witness = { schema_version: "truth-harness.three-route-language-witness.v0", query_sha256: hash(raw),
      cost: expected_optimum, paths: [0, 1, 2].map(lane => expected_patterns.flatMap((pattern, block) =>
        local[pattern][lane].map(vertex => vertex + 12 * block))) };
    return { id, query, raw, witness, cuts, labels, optimum: expected_optimum, count: expected_optimum_count };
  });
});

const args = process.argv.slice(2);
if (args.length > 0) {
  assert.equal(args.length, 2, "expected --proof and a frozen case ID");
  assert.equal(args[0], "--proof");
  const selected = cases.find(({ id }) => id === args[1]);
  assert.ok(selected, "unknown frozen case ID");
  console.log(JSON.stringify(prepareGraphOptimum(selected.raw, canonical(selected.witness), selected.cuts)));
} else {
  const scored = cases.map(({ id, query, raw, witness, cuts, optimum, count }) => {
    const exact = replayThreeRouteLanguage(raw, undefined, { disjointOnly: true, atMost: optimum });
    const ordered = replayThreeRouteLanguageSeries(raw, { cuts, atMost: optimum, ordered: true });
    assert.equal(exact.status, "accepted");
    assert.equal(ordered.status, "accepted");
    assert.equal(ordered.ordered_bound.lower_bound, optimum);
    assert.deepEqual(ordered.certificate, exact.certificate);
    assert.deepEqual(ordered.certificate.disjoint, [[optimum, count]]);
    const below = replayThreeRouteLanguageSeries(raw, { cuts, atMost: String(BigInt(optimum) - 1n), ordered: true });
    assert.equal(below.status, "accepted");
    assert.equal(below.lower_bound, optimum);
    assert.equal(below.work.convolution_updates, 0);
    const cyclic = replayThreeRouteLanguageSeries(raw, { cuts, atMost: optimum });
    assert.deepEqual(cyclic.failure, { condition: "cyclic_state_translations_required", lane: 0 });
    const { challenge_source, solution_source, layers, ...proof } = prepareGraphOptimum(raw, canonical(witness), cuts);
    const initial = query.automata.reduce((key, lane) => 3 * key + lane.initial, 0);
    assert.equal(layers[0][initial], optimum);
    const kernel = json(id + "-kernel.json");
    assert.equal(kernel.status, "accepted");
    assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
    assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
    assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
    const { work: direct_work, certificate_sha256: direct_certificate_sha256 } = exact;
    return { id, vertices: query.vertex_count, optimum, optimal_count: count, query_sha256: hash(raw),
      witness_sha256: hash(canonical(witness)), direct_work, direct_certificate_sha256,
      ordered, below: { lower_bound: below.lower_bound, work: below.work }, proof, kernel,
      source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] };
  });
  const swapped = [cases.slice(0, 2), cases.slice(2)].map(([before, after]) => {
    assert.deepEqual([...before.labels].sort(), [...after.labels].sort());
    const old = canonical({ ...before.witness, query_sha256: hash(after.raw) });
    const { failure } = inspectRegularWireOptimumInputs(after.raw, old);
    assert.deepEqual(failure, { condition: "path_word_rejected", lane: 0, state: 1 });
    return { old_optimum: before.optimum, changed_optimum: after.optimum, old_witness: failure.condition };
  });
  const tooManyMaps = structuredClone(cases[0].query);
  tooManyMaps.automata[0].transitions = [[1, 1, 0], [2, 0, 1], [0, 2, 1]];
  const overLimit = replayThreeRouteLanguageSeries(canonical(tooManyMaps), { ordered: true, cuts: cases[0].cuts });
  assert.equal(overLimit.status, "limited");
  assert.equal(overLimit.reason, "transformation_monoid_limit");
  assert.equal(overLimit.lane, 0);
  const overlapping = read("../three-route-language-series/query.json");
  const defaultMode = replayThreeRouteLanguageSeries(overlapping, { atMost: "5", residueBound: true });
  const orderedMode = replayThreeRouteLanguageSeries(overlapping, { atMost: "5", ordered: true });
  assert.equal(orderedMode.status, "accepted");
  assert.deepEqual(defaultMode.certificate, orderedMode.certificate);
  console.log(JSON.stringify({ status: "replayed", frozen_sha256: suites.map(suite => suite.sha256),
    cases: scored, controls: { swapped, monoid_limit: overLimit, cyclic_overlap: orderedMode.certificate_sha256 } }, null, 2));
}
