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
assert.equal(suite_sha256, "1b05d5c3a8195490b6bef33b9ef25b2868382777e63124ceec41f5e71c6e296c");
const suite = json("suite.json");
const { bridge_costs } = json("../../" + suite.bridge_fees);
const seed = json("../../" + suite.seed);
const language = json("../three-route-language-ordered/wide-suite.json");
const graph = cyclicParityBlocks(seed, suite.blocks, bridge_costs, language);
const width = seed.vertex_count;
const cuts = Array.from({ length: suite.blocks - 1 }, (_, i) => (i + 1) * width - 1);
const local = {
  "10": [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]],
  "01": [[0, 3, 5, 9], [1, 10], [2, 6, 7, 11]],
  "001": [[0, 3, 5, 9], [1, 4, 7, 10], [2, 11]]
};
const cases = suite.cases.map(({ id, labels, optimum, optimal_count, patterns }) => {
  const edits = new Map(suite.reset_bridge_positions.map(([u, v], i) => [u + ":" + v, labels[i]]));
  const edges = graph.edges.map(([u, v, cost, mask, label]) => {
    const marked = u % width === 1 && v % width === 10 && label === "a";
    const fee = marked ? String(BigInt(cost) + BigInt(suite.surcharges[Math.floor(u / width)])) : cost;
    return [u, v, fee, mask, edits.get(u + ":" + v) ?? label];
  });
  const query = { ...graph, edges }, raw = canonical(query);
  const witness = { schema_version: "truth-harness.three-route-language-witness.v0", query_sha256: hash(raw),
    cost: optimum, paths: [0, 1, 2].map(lane => patterns.flatMap((pattern, block) =>
      local[pattern][lane].map(vertex => vertex + width * block))) };
  return { id, query, raw, witness, optimum, optimal_count };
});

function encodingSources() {
  const solution_source = read("../../docs/examples/lean-three-route-wire/MarkedPrice.lean").replace(/\r\n/gu, "\n");
  const proofStart = solution_source.indexOf("  cases used with");
  assert.ok(proofStart > 0);
  const challenge_source = solution_source.slice(0, proofStart) + "  sorry\n";
  return { theorem: "rw_marked_price_replay", solution_source, challenge_source,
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
    const base = replayThreeRouteLanguageSeries(raw, options);
    const reused = replayThreeRouteLanguageSeries(raw, { ...options, priceProfiles: true });
    assert.equal(exact.status, "accepted");
    assert.equal(base.status, "accepted");
    assert.equal(reused.status, "accepted");
    assert.equal(reused.ordered_bound.lower_bound, optimum);
    assert.deepEqual(reused.certificate.disjoint, [[optimum, optimal_count]]);
    assert.deepEqual(reused.certificate, exact.certificate);
    assert.deepEqual(reused.certificate, base.certificate);
    assert.equal(base.work.block_runs, suite.blocks);
    assert.equal(reused.work.block_runs, 1);
    assert.equal(reused.work.price_profile_replays, 1);
    assert.equal(reused.work.price_profile_blocks, suite.blocks);
    assert.equal(new Set(reused.block_summaries.map(summary => summary.query_sha256)).size, 1);
    const below = replayThreeRouteLanguageSeries(raw, { ...options, priceProfiles: true, atMost: String(BigInt(optimum) - 1n) });
    assert.equal(below.lower_bound, optimum);
    assert.equal(below.work.convolution_updates, 0);
    const { challenge_source, solution_source, layers, ...proof } = prepareGraphOptimum(raw, canonical(witness), cuts);
    const initial = query.automata.reduce((key, lane) => 3 * key + lane.initial, 0);
    assert.equal(layers[0][initial], optimum);
    const kernel = json(id + "-kernel.json");
    checkKernel(kernel, proof);
    const export_bytes = measurements.per_cut_export_bytes[index];
    assert.ok(Number.isInteger(export_bytes) && export_bytes > 0 && export_bytes <= 16 * 1024 * 1024);
    return { id, vertices: query.vertex_count, optimum, optimal_count, query_sha256: hash(raw), witness_sha256: hash(canonical(witness)),
      direct: { work: exact.work, certificate_sha256: exact.certificate_sha256 }, baseline: base.work, reused,
      below: { lower_bound: below.lower_bound, convolution_updates: below.work.convolution_updates },
      proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes };
  });
  const copy = structuredClone(cases[0].query);
  copy.edges.find(([u, v]) => u === 2 && v === 11)[2] = "12";
  const altered = canonical(copy), atMost = cases[0].optimum;
  const fallback = replayThreeRouteLanguageSeries(altered, { cuts, atMost, ordered: true, priceProfiles: true });
  const direct = replayThreeRouteLanguage(altered, undefined, { atMost, disjointOnly: true });
  assert.equal(fallback.work.price_profile_blocks, 0);
  assert.deepEqual(fallback.certificate, direct.certificate);
  const encoding = json("encoding-kernel.json");
  checkKernel(encoding, encodingSources());
  assert.deepEqual(measurements.initial_proof, { status: "failed", stage: "export", exit: 137 });
  console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: scored, encoding,
    controls: { second_changing_fee: { price_profile_blocks: fallback.work.price_profile_blocks,
      certificate_sha256: fallback.certificate_sha256, result: fallback.status }, original_export: measurements.initial_proof } }, null, 2));
}
