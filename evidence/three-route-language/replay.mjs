import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { prepareThreeRouteLanguageOptimum } from "../../tools/three-route-language-optimum.mjs";
import { replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";
import { binomialSpectrum, wideLanguageGraph } from "./wide-graph.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const suite_sha256 = hash(read("suite.json"));
const holdout_sha256 = hash(read("holdout-suite.json"));
assert.equal(suite_sha256, "ae66807123fb681d88eda1d692533c96da723255f130a48b31eb251e5bf93f92");
assert.equal(holdout_sha256, "9d4b3d3e969fc283efdc7c486065bde0068c78335fd6762898da9d823e12c1fd");
const suite = json("suite.json");
const { query, expected } = suite;
const wide = json("holdout-suite.json");
const q = read("query.json");
assert.equal(q, canonical(query));
const holdout = wideLanguageGraph(query, wide.diamond_layers_per_commodity, wide.wide_charge);
assert.equal(read("holdout-query.json"), canonical(holdout.query));
assert.equal(holdout.query.vertex_count, wide.expected.vertex_count);

const fields = ["independent", "first_collision", "disjoint"];
function checkSpectra(certificate, reference) {
  for (const field of fields) assert.deepEqual(certificate[field], reference[field], field);
}
function trim({ independent, first_collision, disjoint }, cap) {
  const within = row => row.filter(([cost]) => BigInt(cost) <= BigInt(cap));
  return { independent: within(independent), disjoint: within(disjoint),
    first_collision: first_collision.map(([v, mask, row]) => [v, mask, within(row)]).filter(item => item[2].length) };
}

function seededCases() {
  let rng = 0x37a4291b;
  const next = max => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return (rng >>> 0) % max;
  };
  return Array.from({ length: 72 }, (_, trial) => {
    const vertex_count = 6 + next(3);
    const hasDisjointControl = trial % 4 === 0;
    const sources = hasDisjointControl ? [0, 1, 2] : Array.from({ length: 3 }, () => next(3));
    const targets = hasDisjointControl ? [vertex_count - 3, vertex_count - 2, vertex_count - 1] :
      Array.from({ length: 3 }, (_, i) => (trial + i) % 7 === 0 ? sources[i] : vertex_count - 1 - next(3));
    const edges = [];
    for (let u = 0; u < vertex_count; u++) for (let v = u + 1; v < vertex_count; v++) {
      const privateLane = hasDisjointControl ? sources.findIndex((source, lane) => source === u && targets[lane] === v) : -1;
      if (privateLane >= 0 || next(4) !== 0) edges.push([u, v, String(next(15) - 7),
        privateLane >= 0 ? 1 << privateLane : 1 + next(7), query.alphabet[next(2)]]);
    }
    const automata = query.automata.map(dfa => ({ ...dfa, initial: next(3), accepting:
      (hasDisjointControl ? [0, 1, 2] : [next(3)]) }));
    return { ...query, vertex_count, sources, targets, automata, edges };
  });
}

const seeds = seededCases();
const [oracle, ...generated] = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify([query, ...seeds])
}));
checkSpectra(expected, oracle.accepted);
assert.equal(oracle.accepted.product_minimum, expected.state_copy_only_optimum);
assert.deepEqual(oracle.accepted.product_minimum_collision_states, expected.collision_states);
assert.equal(oracle.language_disabled.disjoint[0][0], expected.ignore_language_optimum);
let generated_feasible = 0, generated_accepted_triples = 0n;
for (const [index, sample] of seeds.entries()) {
  const raw = canonical(sample), reference = generated[index].accepted;
  const trial = replayThreeRouteLanguage(raw);
  assert.equal(trial.status, "accepted");
  checkSpectra(trial.certificate, reference);
  if (reference.disjoint.length) generated_feasible++;
  generated_accepted_triples += reference.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n);
  for (const atMost of ["-3", "0", "5"]) {
    checkSpectra(replayThreeRouteLanguage(raw, undefined, { atMost }).certificate, trim(reference, atMost));
  }
}

const base = replayThreeRouteLanguage(q);
checkSpectra(base.certificate, expected);
const refined = json("refined-query.json");
assert.deepEqual({ ...refined, automata: query.automata }, query);
assert.deepEqual(refined.automata.slice(1), query.automata.slice(1));
function weighted({ initial, accepting, transitions }) {
  const states = transitions.map((_, index) => index);
  return { initial: states.map(state => state === initial ? "1" : "0"), transitions:
    query.alphabet.map((_, letter) => states.map(from => states.map(to => transitions[from][letter] === to ? "1" : "0"))),
  final: states.map(state => accepting.includes(state) ? "1" : "0") };
}
assert.equal(read("equivalence-query.json"), canonical({ schema_version: "truth-harness.weighted-automata-equivalence.v0",
  alphabet: query.alphabet, left: weighted(query.automata[0]), right: weighted(refined.automata[0]) }));
const equivalence = replayWeightedAutomata(read("equivalence-query.json"), read("equivalence-span.json"));
assert.equal(equivalence.conclusion, "equivalent");
const refinedRun = replayThreeRouteLanguage(read("refined-query.json"));
checkSpectra(refinedRun.certificate, base.certificate);

const power = 3 * wide.diamond_layers_per_commodity;
const referenceWide = { independent: binomialSpectrum(expected.independent, power),
  disjoint: binomialSpectrum(expected.disjoint, power), first_collision: expected.first_collision.map(([v, mask, row]) =>
    [v + holdout.width, mask, binomialSpectrum(row, power)]) };
const cases = [];
for (const [frozen, prefix, reference, optimum] of [[suite, "", expected, expected.optimum],
  [wide, "holdout-", referenceWide, wide.expected.optimum]]) {
  const raw = read(prefix + "query.json"), witness = read(prefix + "witness.json"), prices = read(prefix + "prices.json");
  const result = replayThreeRouteLanguage(raw);
  assert.equal(result.status, "accepted");
  assert.equal(result.objective, optimum);
  checkSpectra(result.certificate, reference);
  const caps = ["5", "6"].map(atMost => replayThreeRouteLanguage(raw, undefined, { atMost }));
  for (const [index, cap] of ["5", "6"].entries()) {
    checkSpectra(caps[index].certificate, trim(reference, cap));
    assert.equal(replayThreeRouteLanguage(raw, canonical(caps[index].certificate)).status, "accepted");
  }
  assert.equal(caps[0].lower_bound, optimum);
  assert.equal(caps[1].triple_count_at_or_below, "3");
  const { challenge_source, solution_source, ...proof } = prepareThreeRouteLanguageOptimum(raw, witness, prices);
  assert.equal(proof.status, "prepared");
  assert.equal(proof.lower_bound, optimum);
  assert.deepEqual(proof.lane_floors, ["4", "5", "6"]);
  const kernel = json(prefix + "kernel-receipt.json");
  assert.equal(kernel.status, "accepted");
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
  const { certificate, ...summary } = result;
  const independent_count = String(certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n));
  if (prefix) {
    assert.equal(independent_count, wide.expected.independent_triples);
    assert.equal(summary.triple_count, wide.expected.physical_disjoint_triples);
    assert.ok(certificate.first_collision.every(row => row[0] === wide.expected.first_event_vertex));
  }
  cases.push({ id: frozen.id, independent_count, spectrum: summary, certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)),
    caps: caps.map(({ certificate, ...rest }) => ({ ...rest, certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) })),
    proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] });
}

const wrongMask = structuredClone(base.certificate);
wrongMask.first_collision[3][1] = 3;
const wrong = replayThreeRouteLanguage(q, canonical(wrongMask));
assert.deepEqual(wrong.failure, { condition: "spectrum_mismatch", field: "first_collision" });
const witness = json("witness.json");
const copiedState = prepareThreeRouteLanguageOptimum(q, canonical({ ...witness, cost: "-12",
  paths: [[0, 6, 11], [1, 6, 7, 12], [2, 3, 6, 13]] }), read("prices.json"));
assert.deepEqual(copiedState.failure, { condition: "physical_vertex_reused", lane: 1, vertex: 6 });
const falseWord = prepareThreeRouteLanguageOptimum(q, canonical({ ...witness, cost: "-19",
  paths: [[0, 4, 11], ...witness.paths.slice(1)] }), read("prices.json"));
assert.deepEqual(falseWord.failure, { condition: "path_word_rejected", lane: 0, state: 1 });
const withoutFee = prepareThreeRouteLanguageOptimum(q, read("witness.json"), canonical({ ...json("prices.json"), prices: [] }));
assert.equal(withoutFee.status, "bounded");
assert.equal(withoutFee.lower_bound, expected.state_copy_only_optimum);
const { certificate, ...equivalenceSummary } = equivalence;
console.log(JSON.stringify({ status: "replayed", suite_sha256, holdout_sha256, cases, audit: { random_seed: "37a4291b",
  inputs: seeds.length, feasible_inputs: generated_feasible, accepted_triples: String(generated_accepted_triples),
  cutoff_comparisons: seeds.length * 3 }, equivalence: equivalenceSummary,
controls: { wrong_mask: wrong.failure, aliased_witness: copiedState.failure, rejected_word: falseWord.failure,
  product_only_optimum: oracle.accepted.product_minimum, aliased_states: oracle.accepted.product_minimum_collision_states,
  unlabelled_optimum: oracle.language_disabled.disjoint[0][0], without_physical_price: withoutFee } }, null, 2));
