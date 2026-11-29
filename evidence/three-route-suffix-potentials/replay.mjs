import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { analyticSpectrum, holdoutQuery } from "./oracle.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "6a40e682ebb226937855489afcf04b91012577d1f69d09613bbe856994a98c18");
const frozen = JSON.parse(bytes);
const { expected } = frozen;
const { query, shared } = holdoutQuery(frozen);
assert.equal(query.vertex_count, expected.vertex_count);
const caps = frozen.comparison.cutoffs;
const variants = ["kept_decoy", "no_route"].map(variant => ({ variant, ...holdoutQuery(frozen, variant) }));
const requests = [
  { query, cutoffs: caps },
  ...variants.map(({ query }) => ({ query, cutoffs: ["-8"] }))
];
const oracles = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024, input: JSON.stringify(requests) }));

function spectra({ independent, first_collision, disjoint }) {
  return { independent, first_collision, disjoint };
}

function assess(model, cap, joint, mechanism) {
  const raw = JSON.stringify(model);
  const computed = replayThreeRouteSpectrum(raw, undefined, { atMost: cap, potential: mechanism });
  assert.equal(computed.status, "accepted", JSON.stringify(computed));
  const certificate = JSON.stringify(computed.certificate);
  assert.deepEqual(spectra(computed.certificate), spectra(joint));
  assert.deepEqual(replayThreeRouteSpectrum(raw, certificate, { potential: mechanism }), computed);
  return computed;
}

function compare(model, meeting, cap, oracle, variant) {
  assert.deepEqual(spectra(oracle), analyticSpectrum(frozen, meeting, cap, variant));
  const shared = assess(model, cap, oracle, "shared");
  const suffix = assess(model, cap, oracle, "suffix");
  // Certificates bind the mathematical result. Their bytes don't depend on the replay strategy.
  assert.deepEqual(shared.certificate, suffix.certificate);
  return { certificate_bytes: Buffer.byteLength(JSON.stringify(suffix.certificate)), frontier_work: oracle.work,
    shared: { work: shared.work, cost_ceiling: shared.cost_ceiling }, suffix };
}

const full = assess(query, undefined, oracles[0].full, "shared");
assert.deepEqual(spectra(full.certificate), analyticSpectrum(frozen, shared));
const independentTuples = full.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n);
assert.equal(String(independentTuples), expected.independent_count);
assert.equal(full.triple_count, expected.feasible_count);
assert.equal(full.objective, expected.optimum);
assert.equal(full.optimal_count, expected.optimal_count);

const capped = caps.map((cap, index) => compare(query, shared, cap, oracles[0].cutoffs[index], "frozen"));
assert.deepEqual(capped.map(({ suffix }) => suffix.triple_count_at_or_below), expected.cutoff_feasible_counts);
assert.equal(capped[0].suffix.work.coefficient_updates, 0);
assert.equal(capped[0].suffix.cost_ceiling.reduced_at_most, "-1");
assert.equal(capped[2].suffix.lower_bound, expected.optimum);
const optimal = capped[caps.indexOf(expected.optimum)];
assert.equal(optimal.suffix.cost_ceiling.shift, String(-BigInt(expected.independent_floor)));
assert.equal(optimal.suffix.objective, expected.optimum);
assert.equal(optimal.suffix.optimal_count, expected.optimal_count);
assert.deepEqual(optimal.suffix.certificate.first_collision, expected.first_collision_at_optimum
  .map(([mask, cost, count]) => [shared, mask, [[cost, count]]]));

const raw = JSON.stringify(query);
const actualPeak = optimal.suffix.work.peak_support;
assert.ok(actualPeak < optimal.shared.work.peak_support);
const suffixTight = replayThreeRouteSpectrum(raw, JSON.stringify(optimal.suffix.certificate),
  { potential: "suffix", termBudget: actualPeak });
assert.equal(suffixTight.status, "accepted");
const sharedTight = replayThreeRouteSpectrum(raw, JSON.stringify(optimal.suffix.certificate),
  { potential: "shared", termBudget: actualPeak });
assert.equal(sharedTight.status, "limited");
assert.equal(sharedTight.reason, "term_budget");

// Replay the frozen width control: a branch with local cost exactly eight must be retained.
const [keptDecoy, noRoute] = variants.map(({ variant, query, shared }, index) =>
  compare(query, shared, "-8", oracles[index + 1].cutoffs[0], variant));
assert.deepEqual(keptDecoy.suffix.certificate.first_collision.at(-1),
  [shared, 7, [["-16", "32768"], ["-8", "16384"]]]);
assert.deepEqual(keptDecoy.suffix.certificate.disjoint, optimal.suffix.certificate.disjoint);
assert.equal(noRoute.suffix.cost_ceiling.unreachable_commodity, 2);
assert.equal(noRoute.suffix.work.coefficient_updates, 0);

console.log(JSON.stringify({
  status: "replayed", suite_sha256, cases: [{ id: frozen.id, graph_vertices: query.vertex_count,
    shared_vertex: shared, independent_count: String(independentTuples),
    full_feasible_count: full.triple_count, optimum: full.objective, optimal_count: full.optimal_count,
    full_certificate_bytes: Buffer.byteLength(JSON.stringify(full.certificate)), capped }],
  controls: { tight_term_budget: actualPeak, shared_refusal: sharedTight.reason,
    suffix_replay: suffixTight.status, kept_decoy: keptDecoy.suffix, no_route: noRoute.suffix }
}, null, 2));
