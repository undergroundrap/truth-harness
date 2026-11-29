import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { prepareThreeRouteLanguageOptimum } from "../../tools/three-route-language-optimum.mjs";
import { binomialSpectrum, wideLanguageGraph } from "../three-route-language/wide-graph.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = text => createHash("sha256").update(text).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const earlier = "../three-route-language/";
const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "65c7a8c4aa5975d0f4d70a15df1e53fc8f5f616875dcaef1a5e80b837c25c87d");
const { id, fallback_costs: fallbacks, expected } = json("suite.json");
const seed = json(earlier + "query.json");
const wide = json(earlier + "holdout-suite.json");
const changed = { ...seed, edges: seed.edges.map(([u, v, cost, mask, letter]) => {
  const lane = seed.sources.indexOf(u);
  return lane >= 0 && seed.targets[lane] === v ? [u, v, fallbacks[lane], mask, letter] : [u, v, cost, mask, letter];
}) };
const { query, width } = wideLanguageGraph(changed, wide.diamond_layers_per_commodity, wide.wide_charge);
assert.equal(query.vertex_count, expected.vertex_count);
const q = read("query.json"), p = read("prices.json"), w = read("witness.json");
assert.equal(q, canonical(query));
assert.equal(p, canonical({ ...json(earlier + "holdout-prices.json"), query_sha256: hash(q),
  prices: [[expected.gate, expected.gate_price]] }));

const full = replayThreeRouteLanguage(q);
assert.equal(full.status, "accepted");
assert.deepEqual(full.certificate.disjoint, binomialSpectrum([["-2", "1"], ["2", "1"], ["6", "1"], ["9", "1"]],
  wide.diamond_layers_per_commodity * 3));
assert.equal(full.triple_count, expected.feasible_count);
assert.equal(full.optimal_count, expected.optimum_count);
const atMost = expected.cutoff, disjointOnly = true;
const fullCut = replayThreeRouteLanguage(q, undefined, { atMost });
const blind = replayThreeRouteLanguage(q, undefined, { atMost, disjointOnly });
const guided = replayThreeRouteLanguage(q, undefined, { atMost, disjointOnly, pricesRaw: p });
for (const result of [fullCut, blind, guided]) {
  assert.equal(result.status, "accepted");
  assert.equal(result.objective, expected.optimum);
  assert.deepEqual(result.certificate.disjoint, expected.disjoint_terms);
}
assert.deepEqual(blind.certificate, guided.certificate);
assert.ok(guided.work.coefficient_updates < blind.work.coefficient_updates);
assert.ok(guided.work.peak_pending_coefficients < blind.work.peak_pending_coefficients);
assert.equal(replayThreeRouteLanguage(q, canonical(guided.certificate), { disjointOnly }).status, "accepted");
const lowerCap = expected.lower_infeasible_cutoff;
const blindLow = replayThreeRouteLanguage(q, undefined, { atMost: lowerCap, disjointOnly });
const guidedLow = replayThreeRouteLanguage(q, undefined, { atMost: lowerCap, disjointOnly, pricesRaw: p });
assert.equal(blindLow.lower_bound, expected.optimum);
assert.equal(guidedLow.lower_bound, expected.optimum);
assert.ok(blindLow.work.successor_bundles > 0);
assert.equal(guidedLow.work.successor_bundles, expected.guided_root_successors_for_infeasible_cap);

const stale = replayThreeRouteLanguage(q, undefined, { atMost, disjointOnly, pricesRaw: read(earlier + "holdout-prices.json") });
assert.deepEqual(stale.failure, { condition: "prices_query_digest_mismatch" });
const shape = replayThreeRouteLanguage(q, canonical(fullCut.certificate), { disjointOnly });
assert.equal(shape.error, "invalid_certificate_shape");
const wrong = replayThreeRouteLanguage(q, canonical({ ...guided.certificate, disjoint:
  [["-2", "2"], ...guided.certificate.disjoint.slice(1)] }), { disjointOnly });
assert.deepEqual(wrong.failure, { condition: "spectrum_mismatch", field: "disjoint" });
const skippedPrices = canonical({ ...JSON.parse(p), prices: [[expected.gate, expected.gate_price], [0, "7"], [width + 9, "13"]] });
const skipped = replayThreeRouteLanguage(q, undefined, { atMost, disjointOnly, pricesRaw: skippedPrices });
assert.deepEqual(skipped.certificate, guided.certificate);

const rows = [[0, "5"], [1, "7"], [3, "9"], [6, "13"], [12, "8"]];
let guidance_audits = 0;
for (const raw of [read(earlier + "query.json"), read(earlier + "refined-query.json"), q]) {
  const pricesRaw = canonical({ ...JSON.parse(p), query_sha256: hash(raw), prices: rows });
  for (const limit of ["-12", "-3", "0", "6", "15", "31"]) {
    const reference = replayThreeRouteLanguage(raw, undefined, { atMost: limit });
    const trial = replayThreeRouteLanguage(raw, undefined, { atMost: limit, disjointOnly, pricesRaw });
    assert.equal(trial.status, "accepted");
    assert.deepEqual(trial.certificate.disjoint, reference.certificate.disjoint);
    guidance_audits++;
  }
}

const { challenge_source, solution_source, ...proof } = prepareThreeRouteLanguageOptimum(q, w, p);
assert.equal(proof.status, "prepared");
assert.equal(proof.lower_bound, expected.optimum);
assert.deepEqual(proof.lane_floors, ["-2", "3", "6"]);
const kernel = json("kernel-receipt.json");
assert.equal(kernel.status, "accepted");
assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
const lemma = json("kernel-budget-receipt.json");
const model = read("../../docs/examples/lean-three-route-wire/Model.lean").replace(/\r\n/gu, "\n").trimEnd();
const budget = read("../../docs/examples/lean-three-route-wire/RegularSuffix.lean").replace(/\r\n/gu, "\n").trimEnd();
const solution = model + "\n\n" + budget + "\n";
const body = solution.indexOf(" := by", solution.indexOf("theorem rw_frontier_cutoff_sound"));
assert.ok(body > 0);
assert.equal(lemma.theorem, "rw_frontier_cutoff_sound");
assert.equal(lemma.status, "accepted");
assert.deepEqual(lemma.kernels, ["lean", "nanoda"]);
assert.equal(hash(solution), lemma.submitted_source_sha256);
assert.equal(hash(solution.slice(0, body) + " := by\n  sorry\n"), lemma.challenge_sha256);

function summary({ certificate, ...result }) {
  return { ...result, certificate_bytes: Buffer.byteLength(JSON.stringify(certificate)) };
}
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id, optimum: expected.optimum,
  full: summary(full), full_cutoff: summary(fullCut), disjoint_cutoff: summary(blind), priced_cutoff: summary(guided),
  below_optimum: { unpriced: summary(blindLow), priced: summary(guidedLow) }, disjoint_terms: guided.certificate.disjoint,
  proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)] }],
budget_lemma: lemma, guidance_audits, controls: { stale: stale.failure, shape: shape.error, wrong: wrong.failure,
  extra_unused_prices: skipped.guidance } }, null, 2));
