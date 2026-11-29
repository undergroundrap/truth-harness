import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { restrictThreeRouteCut } from "../../tools/three-route-cut-optimum.mjs";
import { prepareThreeRouteTwoCutOptimum } from "../../tools/three-route-two-cut-optimum.mjs";
import { replayThreeRoutePriceMixture } from "../../tools/three-route-price-ceiling.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { crossingArc, joinFamilies, serialParity } from "./serial-graph.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const canonical = value => JSON.stringify(value) + "\n";
const hash = raw => createHash("sha256").update(raw).digest("hex");
const earlier = "../three-route-price-discovery/";
const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "059b719830a6c9c10f4a6bd3b05b141f543eb0a81cfb214c29fcf61ef668c080");
const { id, block_vertex_count: size, selected_cuts: cuts, expected } = json("suite.json");
const query = serialParity(json(earlier + "query.json"));
const q = read("query.json"), w = read("witness.json"), p = read("two-cut-prices.json");
assert.equal(q, canonical(query));
assert.equal(query.vertex_count, expected.vertex_count);
const singleWitness = json(earlier + "witness.json");
const repeatWitness = joinFamilies(singleWitness.paths, singleWitness.paths, size);
assert.equal(w, canonical({ ...singleWitness, query_sha256: hash(q), paths: repeatWitness }));

const original = json(earlier + "mixture.json");
const mixture = read("mixture.json");
assert.equal(mixture, canonical({ ...original, query_sha256: hash(q),
  families: original.families.map(({ weight, paths }) => ({ weight, paths: joinFamilies(paths, paths, size) })) }));
const whole = replayThreeRoutePriceMixture(q, mixture);
assert.equal(whole.status, "accepted");
assert.equal(whole.integer_price_ceiling, expected.whole_graph_price_ceiling);

const obstructed_single_cuts = [];
for (let cut = query.sources[0]; cut < query.targets[0]; cut++) {
  const families = original.families.map(({ weight, paths }) => ({ weight, paths: cut < size ?
    joinFamilies(singleWitness.paths, paths, size) : joinFamilies(paths, singleWitness.paths, size) }));
  const pivot = crossingArc(families[0].paths[0], cut);
  assert.deepEqual(crossingArc(families[1].paths[0], cut), pivot);
  const child = canonical(restrictThreeRouteCut(query, cut, pivot));
  const checked = replayThreeRoutePriceMixture(child, canonical({ ...original, query_sha256: hash(child), families }));
  assert.equal(checked.status, "accepted");
  assert.equal(checked.integer_price_ceiling, expected.every_single_cut_has_obstructed_branch_ceiling);
  obstructed_single_cuts.push({ cut, pivot, status: checked.status, ceiling: checked.integer_price_ceiling,
    query_sha256: checked.query_sha256, mixture_sha256: checked.mixture_sha256 });
}

const spectrum = replayThreeRouteSpectrum(q);
assert.equal(spectrum.status, "accepted");
assert.equal(spectrum.objective, expected.optimum);
assert.equal(spectrum.triple_count, expected.feasible_count);
assert.equal(spectrum.certificate.disjoint[0][1], expected.optimal_count);
const count = String(spectrum.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n));
assert.equal(count, expected.independent_count);
const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify([{ query, cutoffs: [], enumerate_paths: true }])
}))[0];
for (const field of ["independent", "first_collision", "disjoint"]) {
  assert.deepEqual(spectrum.certificate[field], oracle.full[field]);
  assert.deepEqual(spectrum.certificate[field], oracle.exhaustive[field]);
}

const single = json("../three-route-cut-optimum/cut-prices.json").branches;
const leaves = single.flatMap(([from, to, fees]) => single.map(([from2, to2, fees2]) =>
  [[from, to], [from2 + size, to2 + size], [...fees, ...fees2.map(([vertex, amount]) => [vertex + size, amount])]]));
const packet = { schema_version: "truth-harness.three-route-two-cut-prices.v0", query_sha256: hash(q), cuts, leaves };
assert.equal(p, canonical(packet));
const { challenge_source, solution_source, ...proof } = prepareThreeRouteTwoCutOptimum(q, w, p);
assert.equal(proof.status, "prepared");
assert.equal(proof.lower_bound, expected.optimum);
assert.equal(proof.upper_bound, expected.optimum);
assert.deepEqual(proof.leaf_bounds.map(leaf => leaf.lower_bound), expected.joint_branch_bounds);
const kernel = json("kernel-receipt.json");
assert.equal(kernel.status, "accepted");
assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
assert.equal(kernel.theorem, proof.theorem);
assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
const missing = prepareThreeRouteTwoCutOptimum(q, w, canonical({ ...packet, leaves: leaves.slice(0, -1) }));
assert.equal(missing.failure.condition, "incomplete_two_cut_cover");
const wrong = prepareThreeRouteTwoCutOptimum(q, w,
  canonical({ ...packet, leaves: [[leaves[0][0], [13, 16], leaves[0][2]], ...leaves.slice(1)] }));
assert.equal(wrong.failure.condition, "unowned_or_noncrossing_leaf_arc");

console.log(JSON.stringify({ status: "replayed", suite_sha256, cases: [{ id, optimum: proof.lower_bound,
  independent_count: count, feasible_count: spectrum.triple_count, optimal_count: spectrum.certificate.disjoint[0][1],
  whole, obstructed_single_cuts, proof, kernel, source_bytes: [Buffer.byteLength(challenge_source),
    Buffer.byteLength(solution_source)] }], controls: { missing_leaf: missing.failure, wrong_commodity: wrong.failure } },
null, 2));
