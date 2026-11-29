import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { findThreeRouteWitness, replayThreeRouteWitness } from "../../tools/three-route-witness.mjs";
import { gateQuery, gateSpectrum } from "./oracle.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "a063fc27413fc5a2764b5ffa18f7f49277b4ecfc1670afd3fc44a8968d56a09a");
const frozen = JSON.parse(bytes);
const { expected } = frozen;
const { query, gateCut, gates, outputs } = gateQuery(frozen);
assert.equal(query.vertex_count, expected.vertex_count);
assert.equal(gateCut, expected.gate_cut_after);
const atMost = expected.optimum;
const pins = [{}, { 0: 0 }, { 1: 0 }, { 0: 0, 1: 0 }];
const queries = pins.map(pinned => gateQuery(frozen, pinned).query);
const references = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
], { input: JSON.stringify(queries.map(query => ({ query, cutoffs: [atMost] }))),
  encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));

function spectra({ independent, disjoint, first_collision }) {
  return { independent, disjoint, first_collision };
}

const original = JSON.stringify(query);
const full = replayThreeRouteSpectrum(original);
assert.equal(full.status, "accepted");
assert.equal(full.triple_count, expected.disjoint_full_count);
assert.equal(full.certificate.independent.reduce((sum, [, value]) => sum + BigInt(value), 0n).toString(),
  expected.independent_full_count);
assert.deepEqual(spectra(full.certificate), gateSpectrum(frozen, gates));
assert.deepEqual(spectra(full.certificate), spectra(references[0].full));

const capped = queries.map((variant, index) => {
  const result = replayThreeRouteSpectrum(JSON.stringify(variant), undefined, { atMost, potential: "suffix" });
  assert.equal(result.status, "accepted");
  assert.deepEqual(spectra(result.certificate), gateSpectrum(frozen, gates, atMost, pins[index]));
  assert.deepEqual(spectra(result.certificate), spectra(references[index].cutoffs[0]));
  return result;
});
const [spectrum, onlyFirst, onlySecond, both] = capped;
assert.equal(spectrum.objective, expected.optimum);
assert.equal(spectrum.optimal_count, expected.optimal_count);
assert.deepEqual(spectrum.certificate.first_collision, [[gates[0], 3, [expected.first_collision_before_optimum]]]);
assert.deepEqual([onlyFirst.triple_count_at_or_below, onlySecond.triple_count_at_or_below,
  both.triple_count_at_or_below], ["4096", "4096", "0"]);
assert.equal(both.lower_bound, "-7");
const spectrumPacket = JSON.stringify(spectrum.certificate);

const extraction = Object.fromEntries(["cut", "grouped"].map(strategy => {
  const found = findThreeRouteWitness(original, spectrumPacket, { strategy, maxProbes: 512 });
  assert.equal(found.status, "accepted", JSON.stringify(found));
  assert.equal(found.conclusion, "optimal");
  assert.equal(found.lower_bound, expected.optimum);
  assert.equal(found.objective, expected.optimum);
  const packet = JSON.stringify(found.witness);
  const checked = replayThreeRouteWitness(original, packet);
  assert.deepEqual(checked, found.verification);
  assert.equal(checked.upper_bound, expected.optimum);
  assert.equal(checked.arcs_checked, query.sources.length * expected.path_arcs_per_lane);
  const assignment = found.witness.paths.map(path => gates.findIndex(vertex => path.includes(vertex)));
  assert.ok(expected.gate_assignments.some(tuple => tuple.every((gate, label) => assignment[label] === gate)));
  return [strategy, { witness_bytes: Buffer.byteLength(packet), assignment, found }];
}));

const witness = extraction.cut.found.witness;
const wrongMask = structuredClone(witness);
const gateIndex = wrongMask.paths[0].findIndex(vertex => gates.includes(vertex));
wrongMask.paths[0][gateIndex + 1] = outputs[1];
const collide = structuredClone(witness);
for (const path of collide.paths.slice(0, 2)) path[path.findIndex(vertex => gates.includes(vertex))] = gates[0];
collide.cost = expected.first_collision_before_optimum[0];
const badCost = { ...witness, cost: "-7" };
const stale = { ...witness, query_sha256: "0".repeat(64) };
const rejected = Object.fromEntries([
  ["ownership", wrongMask, "witness_commodity_mask"],
  ["collision", collide, "witness_vertex_collision"],
  ["cost", badCost, "witness_cost"],
  ["query_binding", stale, "query_digest_mismatch"]
].map(([name, packet, expected]) => {
  const checked = replayThreeRouteWitness(original, JSON.stringify(packet));
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, expected);
  return [name, checked.failure];
}));

const budget = findThreeRouteWitness(original, spectrumPacket, { maxProbes: frozen.comparison.controls.probe_budget });
assert.equal(budget.status, "limited");
assert.equal(budget.reason, "probe_budget");
assert.equal(budget.lower_bound, expected.optimum);
assert.equal(budget.witness, undefined);
const emptyBound = replayThreeRouteSpectrum(original, undefined, { atMost: "-9", potential: "suffix" });
const rejectedStart = findThreeRouteWitness(original, JSON.stringify(emptyBound.certificate));
assert.equal(rejectedStart.status, "rejected");
assert.equal(rejectedStart.failure.condition, "accepted_optimal_spectrum_required");
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id: frozen.id, vertex_count: query.vertex_count,
  full_feasible_count: full.triple_count, optimum: spectrum.objective, optimal_count: spectrum.optimal_count,
  spectrum_certificate: spectrum.certificate, extraction }],
  controls: { single_0: onlyFirst.triple_count_at_or_below, single_1: onlySecond.triple_count_at_or_below,
    joint: both.triple_count_at_or_below, rejected, budget, rejected_start: rejectedStart.failure } }, null, 2));
