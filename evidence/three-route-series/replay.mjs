import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteSeries } from "../../tools/three-route-series.mjs";
import { prepareThreeRouteSeriesOptimum } from "../../tools/three-route-series-optimum.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const json = path => JSON.parse(read(path));
const raw = value => JSON.stringify(value) + "\n";
const hash = text => createHash("sha256").update(text).digest("hex");
const suite_sha256 = hash(read("suite.json"));
const holdout_sha256 = hash(read("holdout-suite.json"));
assert.equal(suite_sha256, "24f6d0a7aaa3357a96bc7679b907d66ec9581855f867adb94afe61fd299047a9");
assert.equal(holdout_sha256, "8a3f31647137688be91b459432a5fc4040a677173ceb62874f2882027b82506a");
const suite = json("suite.json");
const holdout = json("holdout-suite.json");
const seed = json("../three-route-price-discovery/query.json");

function graph(shifts) {
  const offset = block => seed.vertex_count * block;
  const edges = [];
  for (const [block, entry] of shifts.entries()) {
    const at = offset(block);
    edges.push(...seed.edges.map(([u, v, cost, mask]) =>
      [at + u, at + v, u === seed.sources[0] && (mask & 1) ? String(BigInt(cost) + BigInt(entry)) : cost, mask]));
    if (block + 1 < shifts.length) edges.push(...seed.targets.map((target, label) =>
      [at + target, offset(block + 1) + seed.sources[label], suite.bridge_costs[label], 1 << label]));
  }
  return { ...seed, vertex_count: offset(shifts.length),
    targets: seed.targets.map(vertex => vertex + offset(shifts.length - 1)), edges };
}

const cases = [];
for (const [frozen, prefix, shifts, runs] of [[suite, "", Array(suite.block_count).fill("0"), 1],
  [holdout, "holdout-", holdout.first_route_entry_shifts, holdout.expected.unique_block_replays]]) {
  const q = read(prefix + "query.json");
  const w = read(prefix + "witness.json");
  const prices = read(prefix + "series-prices.json");
  const kernel = json(prefix + "kernel-receipt.json");
  const query = graph(shifts);
  const { expected } = frozen;
  assert.equal(q, raw(query));
  assert.equal(query.vertex_count, expected.vertices);
  const serial = replayThreeRouteSeries(q);
  assert.equal(serial.status, "accepted");
  assert.deepEqual(serial.separators.map(separator => separator.cut), expected.mandatory_separators);
  assert.equal(serial.triple_count, expected.feasible);
  assert.equal(serial.objective, expected.minimum);
  assert.equal(serial.optimal_count, expected.minimum_count);
  assert.equal(serial.work.block_runs, runs);
  assert.equal(String(serial.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n)), expected.independent);
  const flat = replayThreeRouteSpectrum(q);
  assert.equal(flat.status, "accepted");
  assert.deepEqual(flat.certificate, serial.certificate);
  assert.equal(flat.certificate_sha256, serial.certificate_sha256);
  const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))], {
    encoding: "utf8", input: JSON.stringify([{ query, cutoffs: [], enumerate_paths: false }])
  }))[0].full;
  for (const field of ["independent", "first_collision", "disjoint"]) assert.deepEqual(serial.certificate[field], oracle[field]);
  const combined = serial.work.block_coefficient_updates + serial.work.convolution_updates;
  assert.ok(combined < flat.work.coefficient_updates);
  const { challenge_source, solution_source, ...proof } = prepareThreeRouteSeriesOptimum(q, w, prices);
  assert.equal(proof.status, "prepared");
  assert.equal(proof.lower_bound, expected.minimum);
  assert.equal(proof.upper_bound, expected.minimum);
  assert.deepEqual(proof.block_bounds.map(block => block.lower_bound), shifts);
  assert.equal(proof.bridge_cost, "-6");
  const leaves = proof.block_bounds.reduce((sum, block) => sum + block.branches, 0);
  const product = proof.block_bounds.reduce((sum, block) => sum * block.branches, 1);
  assert.equal(leaves, suite.expected.logical_leaf_bounds);
  assert.equal(product, suite.expected.uncompressed_first_route_branch_product);
  assert.equal(kernel.status, "accepted");
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, proof.challenge_sha256);
  assert.equal(kernel.submitted_source_sha256, proof.solution_sha256);
  const { certificate, ...composition } = serial;
  cases.push({ id: frozen.id, composition, combined_coefficient_updates: combined,
    flat: flat.work, oracle: oracle.work, branch_bounds: leaves, flattened_branch_product: product, proof,
    source_bytes: [Buffer.byteLength(challenge_source), Buffer.byteLength(solution_source)], kernel });
}

const q = json("query.json");
const [bypassEdit, changedMask] = suite.controls;
const edits = [raw({ ...q, edges: [...q.edges, bypassEdit.edit] }), raw({ ...q, edges: q.edges.map(edge =>
  edge[0] === changedMask.replace[0] && edge[1] === changedMask.replace[1] ? changedMask.replace : edge) })];
const cuts = suite.expected.mandatory_separators;
const rejected = edits.map(modified => replayThreeRouteSeries(modified, { cuts }));
for (const result of rejected) assert.deepEqual(result.failure, { condition: "unique_owned_crossing_required", cut: 11 });
const bypass = replayThreeRouteSpectrum(edits[0]);
assert.equal(bypass.status, "accepted");
assert.ok(BigInt(bypass.objective) < BigInt(suite.expected.minimum));
const limited = replayThreeRouteSeries(read("query.json"), { termBudget: 1 });
assert.equal(limited.status, "limited");
const stalePacket = json("holdout-series-prices.json");
stalePacket.block_prices[0] = json("../three-route-cut-optimum/cut-prices.json");
const stale = prepareThreeRouteSeriesOptimum(read("holdout-query.json"), read("holdout-witness.json"), raw(stalePacket));
assert.equal(stale.failure.condition, "complete_block_cut_required");
assert.equal(stale.failure.block_failure.condition, "cut_prices_query_digest_mismatch");
console.log(JSON.stringify({ status: "replayed", suite_sha256, holdout_sha256, cases,
  controls: { rejected, bypass_optimum: bypass.objective, limited, stale: stale.failure } }, null, 2));
