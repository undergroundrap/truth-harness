import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteLanguageSeries } from "../../tools/three-route-language-series.mjs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { prepareThreeRouteLanguageOptimum } from "../../tools/three-route-language-optimum.mjs";
import { cyclicParityBlocks } from "./parity-blocks.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const raw = value => JSON.stringify(value) + "\n";
const hash = text => createHash("sha256").update(text).digest("hex");
const suite_sha256 = hash(read("suite.json"));
const holdout_sha256 = hash(read("holdout-suite.json"));
assert.equal(suite_sha256, "a5b5d794f5142ead5f7b604493321311b82227fc62f24bc80c119187d2b5fe8d");
assert.equal(holdout_sha256, "0a1ffae487ee239957e68be46a578380e127a7e8eb6e392c809d0ffaed33b538");
const suite = json("suite.json"), holdout = json("holdout-suite.json");
const seed = json("../three-route-price-discovery/query.json");
const language = json("../three-route-language/query.json");
const bridge_costs = json("../three-route-series/suite.json").bridge_costs;
const q0 = cyclicParityBlocks(seed, 4, bridge_costs, language);
const [origin, destination, label] = suite.bridge_control.edit;
const q1 = { ...q0, edges: q0.edges.map(arc => arc[0] === origin && arc[1] === destination ? [...arc.slice(0, 4), label] : arc) };
const q2 = cyclicParityBlocks(seed, holdout.block_count, bridge_costs, language);
const cases = [
  { id: suite.id, prefix: "", query: q0, blocks: 4, expected: suite.base_case,
    residues: [0, 0, 0], use: [[0, 1, 2], [1, 2, 3]], objective: suite.base_case.correct_optimum },
  { id: suite.bridge_control.id, prefix: "bridge-", query: q1, blocks: 4, expected: suite.bridge_control,
    residues: [1, 0, 0], use: [[0, 1], [1, 2, 3]], objective: suite.bridge_control.correct_optimum },
  { id: holdout.id, prefix: "holdout-", query: q2, blocks: holdout.block_count, expected: holdout.expected,
    residues: [0, 0, 0], use: [[1, 2, 3, 4, 5, 6], [0, 1, 2]], objective: holdout.expected.optimum }
];
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify(cases.map(({ blocks, residues }) =>
    ({ seed, block_count: blocks, bridge_costs, bridge_state: residues })))
}));
const local = {
  "10": [[0, 9], [1, 4, 7, 10], [2, 5, 8, 11]],
  "01": [[0, 3, 5, 9], [1, 10], [2, 6, 7, 11]],
  "11": [[0, 9], [1, 10], [2, 5, 8, 11]]
};
function makeWitness(q, objective, choices) {
  const paths = [[], [], []];
  for (const [index, pattern] of choices.entries()) {
    for (const [lane, path] of local[pattern].entries()) paths[lane].push(...path.map(vertex => vertex + seed.vertex_count * index));
  }
  return raw({ schema_version: "truth-harness.three-route-language-witness.v0", query_sha256: hash(q), cost: objective, paths });
}
const prices = q => raw({ schema_version: "truth-harness.three-route-language-prices.v0", query_sha256: hash(q), prices: [] });
function summarize({ certificate, ...report }) {
  return { ...report, certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) };
}
const scored = cases.map(({ id, prefix, query, blocks, expected, residues, use, objective }, index) => {
  const q = read(prefix + "query.json");
  assert.equal(q, raw(query));
  const composed = replayThreeRouteLanguageSeries(q);
  assert.equal(composed.status, "accepted");
  assert.deepEqual(composed.initial_after_bridges, residues);
  assert.equal(composed.work.block_runs, 1);
  assert.equal(composed.objective, objective);
  assert.deepEqual(composed.separators.map(({ cut }) => cut), expected.thresholds ?? suite.base_case.thresholds);
  assert.deepEqual(composed.certificate.disjoint, oracle[index].disjoint);
  if (expected.disjoint_spectrum) assert.deepEqual(composed.certificate.disjoint, expected.disjoint_spectrum);
  if (expected.optimum_count) assert.equal(composed.optimal_count, expected.optimum_count);
  if (expected.disjoint_accepted) assert.equal(composed.triple_count, expected.disjoint_accepted);
  const checked = replayThreeRouteLanguage(q);
  assert.deepEqual(checked.certificate.independent, oracle[index].independent);
  assert.deepEqual(checked.certificate.disjoint, composed.certificate.disjoint);
  assert.equal(String(checked.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n)), expected.independent_accepted);
  const frontier = replayThreeRouteLanguage(q, raw(composed.certificate), { disjointOnly: true });
  assert.equal(frontier.status, "accepted");
  assert.equal(frontier.certificate_sha256, composed.certificate_sha256);
  const atMost = prefix.startsWith("holdout") ? "0" : objective;
  const cap = replayThreeRouteLanguageSeries(q, { atMost });
  assert.equal(cap.status, "accepted");
  assert.deepEqual(cap.certificate.disjoint, composed.certificate.disjoint.slice(0, 1));
  assert.equal(replayThreeRouteLanguage(q, raw(cap.certificate), { disjointOnly: true }).status, "accepted");
  const below = replayThreeRouteLanguageSeries(q, { atMost: String(BigInt(objective) - 1n) });
  assert.equal(below.lower_bound, objective);
  const w = read(prefix + "witness.json");
  assert.equal(w, makeWitness(q, objective,
    Array.from({ length: blocks }, (_, block) => use.map(list => list.includes(block) ? "1" : "0").join(""))));
  const witness = prepareThreeRouteLanguageOptimum(q, w, prices(q));
  assert.equal(witness.status, "bounded");
  assert.equal(witness.upper_bound, objective);
  const operations = composed.work.block_coefficient_updates + composed.work.convolution_updates + composed.work.output_updates;
  assert.ok(operations < frontier.work.coefficient_updates);
  return { id, optimum: objective, operations, composed: summarize(composed), frontier: summarize(frontier),
    cap: summarize(cap), below: summarize(below), witness, independent_reference: oracle[index] };
});

assert.equal(scored[0].composed.unconditioned_floor, suite.base_case.local_optima_sum_without_language);
assert.equal(scored[2].composed.unconditioned_floor, holdout.expected.unconditioned_floor);
const q = read("query.json");
const falseComposition = prepareThreeRouteLanguageOptimum(q, makeWitness(q, "-6", Array(4).fill("10")), prices(q));
assert.deepEqual(falseComposition.failure, { condition: "path_word_rejected", lane: 0, state: 1 });
const nontranslation = structuredClone(q0);
nontranslation.automata[1].transitions[1][0] = 0;
const rejected = replayThreeRouteLanguageSeries(raw(nontranslation));
assert.deepEqual(rejected.failure, { condition: "cyclic_state_translations_required", lane: 1 });
assert.equal(replayThreeRouteLanguage(raw(nontranslation)).status, "accepted");
const bypass = replayThreeRouteLanguageSeries(raw({ ...q2, edges: [...q2.edges, [0, 12, "-10", 1, "b"]] }),
  { cuts: holdout.expected.thresholds });
assert.deepEqual(bypass.failure, { condition: "unique_owned_crossing_required", cut: 11 });

const models = "../../docs/examples/lean-three-route-wire/";
const source = ["Model.lean", "Regular.lean", "RegularSeries.lean"].map(file =>
  read(models + file).replace(/\r\n/gu, "\n").trimEnd()).join("\n\n") + "\n";
const kernels = ["rw_split_at_mandatory_bridge", "rw_cyclic_state_of_word", "rw_residue_floor_suite"].map(theorem => {
  const receipt = json(theorem + "-receipt.json");
  assert.equal(receipt.theorem, theorem);
  assert.equal(receipt.status, "accepted");
  assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
  assert.equal(receipt.submitted_source_sha256, hash(source));
  const body = source.indexOf(" := by", source.indexOf("theorem " + theorem + " "));
  const rest = /^(?:def|private theorem|theorem) /mu.exec(source.slice(body + 6));
  assert.ok(body > 0);
  const challenge = source.slice(0, body) + " := by\n  sorry\n" + (rest ? "\n" + source.slice(body + 6 + rest.index) : "");
  assert.equal(receipt.challenge_sha256, hash(challenge));
  return receipt;
});
console.log(JSON.stringify({ status: "replayed", suite_sha256, holdout_sha256, cases: scored, kernels,
  controls: { false_composition: falseComposition.failure, nontranslation: rejected.failure, bypass: bypass.failure } }, null, 2));
