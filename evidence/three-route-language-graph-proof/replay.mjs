import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayThreeRouteLanguage } from "../../tools/three-route-language.mjs";
import { prepareGraphOptimum } from "./prepare-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const json = file => JSON.parse(read(file));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const suite_sha256 = hash(read("suite.json"));
assert.equal(suite_sha256, "e05817cb0f261ebed01a059ea694546ea93d50e6a0a90225e62c25552ea92df0");
const suite = json("suite.json"), recorded = json("admission-metrics.json");

const cases = suite.cases.map(({ id, cuts, query, witness, receipt, vertices, optimum, optima }, index) => {
  const original = read(query), path = read(witness);
  assert.equal(JSON.parse(original).vertex_count, vertices);
  const frontier = replayThreeRouteLanguage(original, undefined, { disjointOnly: true, atMost: optimum });
  const below = replayThreeRouteLanguage(original, undefined, { disjointOnly: true, atMost: String(BigInt(optimum) - 1n) });
  assert.equal(frontier.status, "accepted");
  assert.deepEqual(frontier.certificate.disjoint, [[optimum, optima]]);
  assert.equal(below.status, "accepted");
  assert.equal(below.lower_bound, optimum);
  const { challenge_source, solution_source, layers, ...proof } = prepareGraphOptimum(original, path, cuts);
  const initial = JSON.parse(original).automata.reduce((key, lane) => 3 * key + lane.initial, 0);
  assert.equal(layers[0][initial], optimum);
  const kernel = json(receipt);
  assert.equal(kernel.status, "accepted");
  assert.equal(kernel.theorem, proof.theorem);
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
  const export_bytes = recorded.export_bytes[index];
  assert.ok(Number.isInteger(export_bytes) && export_bytes > 0 && export_bytes <= 16 * 1024 * 1024);
  return { id, vertices, optimum, optima, cuts, query_sha256: hash(original), witness_sha256: hash(path),
    independent_frontier: frontier.certificate_sha256, lower_cutoff: below.certificate_sha256,
    potential_global_path_products: String(27n ** BigInt(cuts.length + 1)),
    proof, kernel, source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], export_bytes };
});

const first = suite.cases[0];
const invalid = prepareGraphOptimum(read(first.query), read(first.witness), first.cuts, { corruptRoot: true });
assert.equal(invalid.layers[0][0], "4");
assert.equal(invalid.challenge_sha256, cases[0].proof.challenge_sha256);
assert.notEqual(invalid.solution_sha256, cases[0].proof.solution_sha256);
assert.throws(() => prepareGraphOptimum(read(first.query), read(first.witness), [5, 23, 35]),
  { message: "unique_owned_crossing_required" });
assert.deepEqual(recorded.controls, {
  corrupted_root: { status: "rejected", stage: "export", exit: 1, receipt_produced: false },
  transplant: { status: "rejected", stage: "compare", exit: 1, receipt_produced: false }
});
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases,
  controls: { ...recorded.controls, nonmandatory_crossing: "unique_owned_crossing_required" } }, null, 2));
