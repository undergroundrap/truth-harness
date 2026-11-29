import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { prepareThreeRouteCutOptimum, restrictThreeRouteCut } from "../../tools/three-route-cut-optimum.mjs";
import { replayThreeRoutePriceMixture } from "../../tools/three-route-price-ceiling.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { replayThreeRouteWitness } from "../../tools/three-route-witness.mjs";
import { liftParityToInteriorCut, liftRelaxedFamilies, shiftInteriorVertex } from "./later-graph.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const source_sha256 = hash(read("source-suite.json"));
const later_sha256 = hash(read("later-suite.json"));
assert.equal(source_sha256, "aed6a4ce650757b181a8c19aba8d6bbba2522b9f6298c66d45925276a5fa7d8e");
assert.equal(later_sha256, "8a2eacbf8f90046715ce2f95f35622d92ef3d21da813538db1edece3bd2a9c07");
const source = json("source-suite.json"), later = json("later-suite.json");
const prior = "../three-route-price-discovery/";
const baseQuery = json(prior + "query.json");
const basePrices = json("cut-prices.json"), laterPrices = json("later-cut-prices.json");
const wide = liftParityToInteriorCut(baseQuery, later.prefix_charge);
assert.equal(read("later-query.json"), canonical(wide));
assert.equal(wide.vertex_count, later.expected.vertex_count);
assert.equal(basePrices.cut, source.source_vertex);
assert.equal(laterPrices.cut, later.later_cut);
assert.deepEqual(basePrices.branches.map(([from, to]) => [from, to]),
  source.expected.first_destinations.map(to => [source.source_vertex, to]));
assert.deepEqual(laterPrices.branches.map(([from, to]) => [from, to]), later.expected.later_crossing_arcs);
for (const [from, to, fees] of laterPrices.branches) {
  assert.ok(from === 3 || from === 4);
  const earlier = basePrices.branches.find(([, oldTo]) => oldTo === to - 2);
  assert.deepEqual(fees, earlier[2].map(([vertex, price]) => [shiftInteriorVertex(vertex), price]));
}

function spectra({ independent, first_collision, disjoint }) {
  return { independent, first_collision, disjoint };
}

function sumSpectra(rows) {
  const out = new Map();
  for (const row of rows) {
    for (const [cost, count] of row) out.set(cost, (out.get(cost) ?? 0n) + BigInt(count));
  }
  return [...out].sort(([a], [b]) => BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0)
    .map(([cost, count]) => [cost, String(count)]);
}

function checkCase({ id, queryRaw, witnessRaw, priceRaw, leaves, receiptPath }) {
  const query = JSON.parse(queryRaw), prices = JSON.parse(priceRaw);
  const original = replayThreeRouteSpectrum(queryRaw);
  assert.equal(original.status, "accepted");
  assert.equal(original.objective, "0");
  const children = prices.branches.map(([from, to]) => restrictThreeRouteCut(query, prices.cut, [from, to]));
  const reference = JSON.parse(execFileSync("python3", [
    fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
  ], { encoding: "utf8", input: JSON.stringify([query, ...children].map(query =>
    ({ query, cutoffs: [], enumerate_paths: true }))) }));
  assert.deepEqual(spectra(original.certificate), spectra(reference[0].full));
  assert.deepEqual(spectra(original.certificate), spectra(reference[0].exhaustive));
  const checkedChildren = children.map((child, index) => {
    const exact = replayThreeRouteSpectrum(canonical(child));
    assert.equal(exact.status, "accepted");
    assert.equal(exact.objective, leaves[index]);
    assert.deepEqual(spectra(exact.certificate), spectra(reference[index + 1].full));
    assert.deepEqual(spectra(exact.certificate), spectra(reference[index + 1].exhaustive));
    return exact;
  });
  for (const field of ["independent", "disjoint"]) {
    assert.deepEqual(sumSpectra(checkedChildren.map(child => child.certificate[field])), original.certificate[field]);
  }
  const proof = prepareThreeRouteCutOptimum(queryRaw, witnessRaw, priceRaw);
  assert.equal(proof.status, "prepared");
  assert.equal(proof.lower_bound, "0");
  assert.equal(proof.upper_bound, "0");
  assert.deepEqual(proof.branch_bounds.map(row => row.lower_bound), leaves);
  assert.equal(replayThreeRouteWitness(queryRaw, witnessRaw).upper_bound, "0");
  const { challenge_source, solution_source, ...preparation } = proof;
  const kernel = json(receiptPath);
  assert.equal(kernel.status, "accepted");
  assert.equal(kernel.theorem, proof.theorem);
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, hash(challenge_source));
  assert.equal(kernel.submitted_source_sha256, hash(solution_source));
  return { id, preparation, kernel, feasible_count: original.triple_count, optimal_count: original.optimal_count,
    independent_count: original.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n).toString(),
    branch_counts: checkedChildren.map(child => child.triple_count) };
}

const raw = read(prior + "query.json"), witness = read(prior + "witness.json");
const laterRaw = read("later-query.json"), laterWitness = read("later-witness.json");
const cases = [
  checkCase({ id: source.id, queryRaw: raw, witnessRaw: witness, priceRaw: read("cut-prices.json"),
    leaves: source.expected.branch_optima, receiptPath: "kernel-receipt.json" }),
  checkCase({ id: later.id, queryRaw: laterRaw, witnessRaw: laterWitness, priceRaw: read("later-cut-prices.json"),
    leaves: later.expected.branch_optima, receiptPath: "later-kernel-receipt.json" })
];
for (const field of ["feasible_count", "optimal_count", "independent_count"]) {
  assert.equal(cases[1][field], later.expected[field]);
}

const negative = {};
for (const [name, queryRaw, witnessRaw, packet, condition] of [
  ["missing_source_fallback", raw, witness, { ...basePrices, branches: basePrices.branches.slice(0, -1) },
    "incomplete_cut_split"],
  ["duplicated_source_arc", raw, witness, { ...basePrices, branches: [...basePrices.branches, basePrices.branches[0]] },
    "duplicate_cut_branch"],
  ["missing_paid_prefix", laterRaw, laterWitness, { ...laterPrices,
    branches: laterPrices.branches.filter(([from]) => from !== 3) }, "incomplete_cut_split"],
  ["missing_later_fallback", laterRaw, laterWitness, { ...laterPrices, branches: laterPrices.branches.slice(0, -1) },
    "incomplete_cut_split"],
  ["inactive_cut", laterRaw, laterWitness, { ...laterPrices, cut: wide.targets[0] }, "inactive_first_commodity_cut"]
]) {
  const result = prepareThreeRouteCutOptimum(queryRaw, witnessRaw, canonical(packet));
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  negative[name] = result.failure;
}
const weak = prepareThreeRouteCutOptimum(raw, witness, canonical({
  ...basePrices, branches: [[...basePrices.branches[0].slice(0, 2), []], ...basePrices.branches.slice(1)]
}));
assert.equal(weak.status, "bounded");
assert.equal(weak.lower_bound, "-1");
assert.equal(weak.upper_bound, "0");

const early = prepareThreeRouteCutOptimum(laterRaw, laterWitness, canonical({
  ...laterPrices, cut: later.source_cut, branches: [[0, 3, []], [0, 4, []]]
}));
assert.equal(early.status, "bounded");
assert.deepEqual(early.branch_bounds.map(row => row.lower_bound), later.expected.source_cut_price_bounds);
const mixture = json(prior + "mixture.json");
const earlyCeilings = [3, 4].map(origin => {
  const child = canonical(restrictThreeRouteCut(wide, later.source_cut, [0, origin]));
  const ceiling = replayThreeRoutePriceMixture(child, canonical({
    ...mixture, query_sha256: hash(child), families: liftRelaxedFamilies(mixture.families, origin)
  }));
  assert.equal(ceiling.status, "accepted");
  assert.equal(ceiling.integer_price_ceiling, "-1");
  return { arc: [0, origin], ceiling };
});

console.log(JSON.stringify({ status: "replayed", source_sha256, later_sha256, cases,
  controls: { negative, weakened: weak, early_cut: early, early_price_ceilings: earlyCeilings } }, null, 2));
