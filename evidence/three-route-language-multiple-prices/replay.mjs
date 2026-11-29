import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { replayThreeRouteLanguageSeries } from "../../tools/three-route-language-series.mjs";
import { cyclicParityBlocks } from "../three-route-language-series/parity-blocks.mjs";
import { prepareGraphOptimum } from "../three-route-language-graph-proof/prepare-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "e2135dc8723c7b178bc0738ce3b809ab9b3eef68112c2daac45f25350e3d3e40");
const suite = json("suite.json");
const { bridge_costs } = json("../../" + suite.bridge_fees);
const seed = json("../../" + suite.seed);
const language = json("../../" + suite.language);
const graph = cyclicParityBlocks(seed, suite.blocks, bridge_costs, language);
const width = seed.vertex_count;
const cuts = Array.from({ length: suite.blocks - 1 }, (_, i) => (i + 1) * width - 1);
const local = {
  "10": [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]],
  "01": [[0, 3, 5, 9], [1, 10], [2, 6, 7, 11]],
  "001": [[0, 3, 5, 9], [1, 4, 7, 10], [2, 11]]
};
function priceEdges(edges, firstPremium, secondPremium) {
  return edges.map(([u, v, cost, mask, label]) => {
    const block = Math.floor(u / width);
    const first = u % width === 0 && v % width === 9 && label === "a";
    const second = u % width === 1 && v % width === 10 && label === "a";
    const fee = first ? String(BigInt(firstPremium[block]) - 3n) :
      second ? String(BigInt(secondPremium[block]) - 2n) : cost;
    return [u, v, fee, mask, label];
  });
}

const cases = suite.cases.map(({ id, labels, optimum, optimal_count, patterns }) => {
  const edits = new Map(suite.reset_bridge_positions.map(([u, v], i) => [u + ":" + v, labels[i]]));
  const edges = priceEdges(graph.edges, suite.first_lane_premiums, suite.second_lane_premiums)
    .map(([u, v, fee, mask, label]) => [u, v, fee, mask, edits.get(u + ":" + v) ?? label]);
  const query = { ...graph, edges }, raw = canonical(query);
  const witness = { schema_version: "truth-harness.three-route-language-witness.v0", query_sha256: hash(raw),
    cost: optimum, paths: [0, 1, 2].map(lane => patterns.flatMap((pattern, block) =>
      local[pattern][lane].map(vertex => vertex + width * block))) };
  return { id, query, raw, witness, optimum, optimal_count };
});

function encodingSources() {
  const solution_source = read("../../docs/examples/lean-three-route-wire/MixedPrice.lean").replace(/\r\n/gu, "\n");
  const proofStart = solution_source.indexOf("  have stridePositive");
  assert.ok(proofStart > 0);
  const challenge_source = solution_source.slice(0, proofStart) + "  sorry\n";
  return { theorem: "rw_decode_price_signature", solution_source, challenge_source,
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source) };
}

function checkKernel(receipt, proof) {
  assert.equal(receipt.status, "accepted");
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(receipt.theorem, proof.theorem);
  assert.equal(receipt.challenge_sha256, proof.challenge_sha256);
  assert.equal(receipt.submitted_source_sha256, proof.solution_sha256);
}

const args = process.argv.slice(2);
if (args.length > 0) {
  assert.equal(args.length, 2, "expected --proof and a frozen case ID");
  assert.equal(args[0], "--proof");
  if (args[1] === "encoding") console.log(JSON.stringify(encodingSources()));
  else {
    const selected = cases.find(item => item.id === args[1]);
    assert.ok(selected, "unknown frozen case ID");
    console.log(JSON.stringify(prepareGraphOptimum(selected.raw, canonical(selected.witness), cuts)));
  }
} else {
  const measurements = json("admission-metrics.json");
  const scored = cases.map(({ id, query, raw, witness, optimum, optimal_count }, index) => {
    const options = { cuts, atMost: optimum, ordered: true };
    const exact = replayThreeRouteLanguage(raw, undefined, { atMost: optimum, disjointOnly: true });
    const base = replayThreeRouteLanguageSeries(raw, { ...options, priceProfiles: true });
    const reused = replayThreeRouteLanguageSeries(raw, { ...options, priceProfiles: true, priceProfileLimit: 2 });
    assert.equal(exact.status, "accepted");
    assert.equal(base.status, "accepted");
    assert.equal(reused.status, "accepted");
    assert.equal(reused.ordered_bound.lower_bound, optimum);
    assert.deepEqual(reused.certificate.disjoint, [[optimum, optimal_count]]);
    assert.deepEqual(reused.certificate, exact.certificate);
    assert.deepEqual(reused.certificate, base.certificate);
    assert.equal(base.work.block_runs, suite.blocks);
    assert.equal(base.work.price_profile_blocks, 0);
    assert.equal(reused.work.block_runs, 1);
    assert.equal(reused.work.price_profile_replays, 1);
    assert.equal(reused.work.price_profile_blocks, suite.blocks);
    assert.equal(new Set(reused.block_summaries.map(summary => summary.query_sha256)).size, 1);
    assert.ok(reused.block_summaries.every(summary => summary.price_profile.marked_arcs.length === 2));
    const below = replayThreeRouteLanguageSeries(raw, { ...options, priceProfiles: true, priceProfileLimit: 2, atMost: String(BigInt(optimum) - 1n) });
    assert.equal(below.lower_bound, optimum);
    assert.equal(below.work.convolution_updates, 0);
    const { challenge_source, solution_source, layers, ...proof } = prepareGraphOptimum(raw, canonical(witness), cuts);
    const initial = query.automata.reduce((key, lane) => 3 * key + lane.initial, 0);
    assert.equal(layers[0][initial], optimum);
    const kernel = json(id + "-kernel.json");
    checkKernel(kernel, proof);
    const export_bytes = measurements.export_bytes[index];
    assert.ok(Number.isInteger(export_bytes) && export_bytes > 0 && export_bytes <= 16 * 1024 * 1024);
    return { id, vertices: query.vertex_count, optimum, optimal_count, query_sha256: hash(raw), witness_sha256: hash(canonical(witness)),
      direct: { work: exact.work, certificate_sha256: exact.certificate_sha256 }, baseline: base.work, reused,
      below: { lower_bound: below.lower_bound, convolution_updates: below.work.convolution_updates },
      proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes };
  });
  const copy = structuredClone(cases[0].query);
  const [origin, destination, fee] = suite.controls.third_varying_arc;
  copy.edges.find(([u, v]) => u === origin && v === destination)[2] = fee;
  const altered = canonical(copy), atMost = cases[0].optimum;
  const fallback = replayThreeRouteLanguageSeries(altered, { cuts, atMost, ordered: true, priceProfiles: true, priceProfileLimit: 2 });
  const direct = replayThreeRouteLanguage(altered, undefined, { atMost, disjointOnly: true });
  assert.equal(fallback.work.price_profile_blocks, 0);
  assert.deepEqual(fallback.certificate, direct.certificate);
  const encoding = json("encoding-kernel.json");
  checkKernel(encoding, encodingSources());
  const bothText = read("both-marks-control.json");
  const both_sha256 = hash(bothText);
  assert.equal(both_sha256, "7ac18fb1b76d95c2351f5bced03fc24c86769874c3b1f6974f24610a42d682d9");
  const both = JSON.parse(bothText);
  const free = { ...language, automata: language.automata.map(dfa => ({ ...dfa, accepting: [0, 1, 2] })) };
  const bothGraph = cyclicParityBlocks(seed, both.blocks, bridge_costs, free);
  bothGraph.edges = priceEdges(bothGraph.edges, both.first_lane_premiums, both.second_lane_premiums);
  const bothRaw = canonical(bothGraph);
  const bothReused = replayThreeRouteLanguageSeries(bothRaw, { ordered: true, priceProfiles: true, priceProfileLimit: 2 });
  const bothDirect = replayThreeRouteLanguage(bothRaw, undefined, { disjointOnly: true });
  assert.equal(bothReused.status, "accepted");
  assert.deepEqual(bothReused.certificate, bothDirect.certificate);
  assert.equal(bothReused.objective, both.optimum);
  assert.equal(bothReused.optimal_count, both.optimal_count);
  assert.equal(bothReused.work.price_profile_blocks, both.blocks);
  console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: scored, encoding,
    controls: { third_changing_fee: { price_profile_blocks: fallback.work.price_profile_blocks,
      certificate_sha256: fallback.certificate_sha256, result: fallback.status },
    both_marked_arcs: { id: both.id, input_sha256: both_sha256, objective: bothReused.objective,
      optimal_count: bothReused.optimal_count, certificate_sha256: bothReused.certificate_sha256 } } }, null, 2));
}
