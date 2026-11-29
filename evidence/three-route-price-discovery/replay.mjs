import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { binaryChoiceGraph } from "../three-pair-marginals/choice-graph.mjs";
import { prepareThreeRouteKernelInput } from "../../tools/three-route-kernel-input.mjs";
import { replayThreeRoutePriceMixture } from "../../tools/three-route-price-ceiling.mjs";
import { discoverThreeRoutePrices } from "../../tools/three-route-price-discovery.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { findThreeRouteWitness } from "../../tools/three-route-witness.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const canonical = value => JSON.stringify(value) + "\n";
const suite_sha256 = createHash("sha256").update(read("suite.json")).digest("hex");
assert.equal(suite_sha256, "b61be2a4626f1aa5f970a1702fc9f3fa10b0d6d8db30e4af921f8e3f4cee2d79");
const frozen = json("suite.json");
const prior = "../three-route-kernel-bound/";

const transfer = [
  ["original", "", prior + "prices.json", prior + "kernel-receipt.json", "-10", 2],
  ["edited", "edited-", "edited-found-prices.json", "edited-found-kernel-receipt.json", "-11", 2],
  ["holdout", "holdout-", prior + "holdout-prices.json", prior + "holdout-kernel-receipt.json", "-8", 3]
].map(([id, prefix, prices, receipt, optimum, variables]) => {
  const qRaw = read(prior + prefix + "query.json"), wRaw = read(prior + prefix + "witness.json");
  const discovery = discoverThreeRoutePrices(qRaw, wRaw);
  assert.equal(discovery.status, "prepared", JSON.stringify(discovery));
  assert.equal(discovery.search.status, "sat");
  assert.equal(discovery.search.price_variables, variables);
  assert.equal(discovery.lower_bound, optimum);
  assert.equal(discovery.upper_bound, optimum);
  // Several price vectors can close the same problem. Check the solver's live proposal and replay
  // the specific saved proposal that was tested in both kernels.
  const packet = json(prices);
  const prepared = prepareThreeRouteKernelInput(qRaw, wRaw, read(prices));
  assert.equal(prepared.status, "prepared");
  assert.equal(prepared.lower_bound, optimum);
  assert.equal(prepared.upper_bound, optimum);
  const checked = json(receipt);
  assert.deepEqual(checked.kernels, ["lean", "nanoda"]);
  assert.equal(checked.status, "accepted");
  assert.equal(checked.challenge_sha256, prepared.challenge_sha256);
  assert.equal(checked.submitted_source_sha256, prepared.solution_sha256);
  return { id, optimum, status: discovery.status, search: discovery.search, saved_proposal: packet, kernel: checked };
});

const model = binaryChoiceGraph(frozen.pairs, frozen.cheap_costs, frozen.opposite);
const { vertex_count, sources, targets } = model;
const edges = model.masks.flatMap((arcs, label) => [
  ...arcs, [sources[label], targets[label], frozen.fallback_costs[label]]
].map(arc => [...arc, 1 << label]));
const query = { schema_version: "truth-harness.three-route-spectrum.v0", vertex_count, sources, targets, edges };
const qRaw = read("query.json"), wRaw = read("witness.json"), mRaw = read("mixture.json");
assert.equal(qRaw, canonical(query));
const { expected } = frozen;
assert.equal(vertex_count, expected.vertex_count);

const reference = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
], { encoding: "utf8", input: JSON.stringify([{ query, cutoffs: [expected.optimum], enumerate_paths: true }]) }))[0];
const exact = replayThreeRouteSpectrum(qRaw);
assert.equal(exact.status, "accepted");
assert.equal(exact.objective, expected.optimum);
assert.equal(exact.triple_count, expected.feasible_count);
assert.equal(exact.optimal_count, expected.optimal_count);
assert.equal(exact.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n).toString(),
  expected.independent_count);
for (const field of ["independent", "first_collision", "disjoint"]) {
  assert.deepEqual(exact.certificate[field], reference.full[field]);
  assert.deepEqual(exact.certificate[field], reference.exhaustive[field]);
}
const found = findThreeRouteWitness(qRaw, JSON.stringify(exact.certificate));
assert.equal(found.status, "accepted");
assert.equal(wRaw, canonical(found.witness));
const discovered = discoverThreeRoutePrices(qRaw, wRaw);
assert.equal(discovered.status, "bounded");
assert.equal(discovered.search.status, expected.integer_price_solver);
assert.equal(discovered.lower_bound, expected.unlimited_price_ceiling);
assert.equal(discovered.upper_bound, expected.optimum);

const families = frozen.mixture_choices.map(bits => ({ weight: "1",
  paths: bits.map((bit, label) => model.chosen[label][bit]) }));
assert.equal(mRaw, canonical({ schema_version: "truth-harness.three-route-price-mixture.v0",
  query_sha256: exact.query_sha256, families }));
const ceiling = replayThreeRoutePriceMixture(qRaw, mRaw);
assert.equal(ceiling.status, "accepted");
assert.equal(ceiling.integer_price_ceiling, expected.unlimited_price_ceiling);
assert.equal(BigInt(ceiling.ceiling.numerator), BigInt(expected.unlimited_price_ceiling) * BigInt(ceiling.ceiling.denominator));
const kernel = json("../ring-price-ceiling/kernel-mixture-ceiling-receipt.json");
assert.equal(kernel.status, "accepted");
assert.equal(kernel.theorem, "ring_price_mixture_ceiling");
assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);

const baseline = JSON.parse(mRaw);
const duplicated = { ...baseline, families: [baseline.families[0], baseline.families[0]] };
const invalidArc = structuredClone(baseline);
invalidArc.families[0].paths[0][2] = model.chosen[1][1][2];
const rejections = {};
for (const [name, control, condition] of [
  ["duplicate_family", duplicated, "average_arrival_capacity"],
  ["unowned_arc", invalidArc, "witness_commodity_mask"],
  ["wrong_graph_binding", { ...baseline, query_sha256: "0".repeat(64) }, "query_digest_mismatch"]
]) {
  const result = replayThreeRoutePriceMixture(qRaw, canonical(control));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  rejections[name] = result.failure;
}

console.log(JSON.stringify({ status: "replayed", suite_sha256, transfer,
  cases: [{ id: frozen.id, optimum: exact.objective, optimum_count: exact.optimal_count, full_feasible_count: exact.triple_count,
    search: discovered.search, price_interval: [discovered.lower_bound, discovered.upper_bound], ceiling,
    arithmetic_kernel: kernel }], rejections }, null, 2));
