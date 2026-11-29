import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { prepareThreeRouteKernelInput } from "../../tools/three-route-kernel-input.mjs";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";
import { findThreeRouteWitness } from "../../tools/three-route-witness.mjs";
import { gateQuery } from "../three-route-cut-witness/oracle.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const hash = raw => createHash("sha256").update(raw).digest("hex");
const canonical = value => JSON.stringify(value) + "\n";
const suiteRaw = read("suite.json");
const suite_sha256 = hash(suiteRaw);
assert.equal(suite_sha256, "6d8939176c8eec605191c1193355fcdafdb5546de7be89c1a1553f77b3dafa3f");
const frozen = JSON.parse(suiteRaw);
const { expected, changed_edge, vertex_count, sources, targets, edges } = frozen;
const graph = { schema_version: "truth-harness.three-route-spectrum.v0", vertex_count, sources, targets, edges };
const edited = structuredClone(graph);
edited.edges[changed_edge.edge][2] = changed_edge.cost;
const specifications = [
  { graph, costs: expected, fees: frozen.prices, prefix: "" },
  { graph: edited, costs: changed_edge, fees: changed_edge.prices, prefix: "edited-" }
];
const oracle = JSON.parse(execFileSync("python3", [
  fileURLToPath(new URL("../three-route-cutoff/oracle.py", import.meta.url))
], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024, input: JSON.stringify(specifications.map(({ graph, costs }) =>
  ({ query: graph, cutoffs: [costs.optimum], enumerate_paths: true }))) }));

function verifySpectrum(receipt, reference) {
  for (const field of ["independent", "first_collision", "disjoint"]) {
    assert.deepEqual(receipt.certificate[field], reference[field]);
  }
}

function verifyPrepared(prefix, prepared) {
  const { challenge_source, solution_source, ...proof } = prepared;
  const kernel = json(prefix + "kernel-receipt.json");
  assert.equal(kernel.status, "accepted");
  assert.equal(kernel.theorem, prepared.theorem);
  assert.deepEqual(kernel.kernels, ["lean", "nanoda"]);
  assert.equal(kernel.challenge_sha256, hash(challenge_source));
  assert.equal(kernel.submitted_source_sha256, hash(solution_source));
  return { proof, kernel };
}

const checked = specifications.map(({ graph, costs, fees, prefix }, index) => {
  const qRaw = read(prefix + "query.json"), wRaw = read(prefix + "witness.json"), pRaw = read(prefix + "prices.json");
  assert.equal(qRaw, canonical(graph));
  const full = replayThreeRouteSpectrum(qRaw);
  assert.equal(full.status, "accepted");
  assert.equal(full.triple_count, expected.feasible_count);
  const independent = full.certificate.independent.reduce((sum, [, count]) => sum + BigInt(count), 0n);
  assert.equal(String(independent), expected.independent_count);
  verifySpectrum(full, oracle[index].full);
  verifySpectrum(full, oracle[index].exhaustive);
  const capped = replayThreeRouteSpectrum(qRaw, undefined, { atMost: costs.optimum, potential: "suffix" });
  assert.equal(capped.status, "accepted");
  assert.equal(capped.objective, costs.optimum);
  assert.equal(capped.optimal_count, "1");
  verifySpectrum(capped, oracle[index].cutoffs[0]);
  const found = findThreeRouteWitness(qRaw, JSON.stringify(capped.certificate));
  assert.equal(found.status, "accepted");
  assert.deepEqual(found.witness.paths, costs.witness);
  assert.equal(wRaw, canonical(found.witness));
  assert.deepEqual(JSON.parse(pRaw).prices, fees);
  const prepared = prepareThreeRouteKernelInput(qRaw, wRaw, pRaw);
  assert.equal(prepared.status, "prepared");
  assert.equal(prepared.lower_bound, costs.optimum);
  assert.equal(prepared.upper_bound, costs.optimum);
  const grounded = verifyPrepared(prefix, prepared);
  return { qRaw, wRaw, pRaw, prepared, score: { ...grounded, spectrum: capped.certificate,
    witness: found.witness, full_route_count: full.triple_count } };
});

const earlier = json("../three-route-cut-witness/suite.json");
const wider = gateQuery(earlier);
const widerQuery = read("holdout-query.json");
assert.equal(widerQuery, canonical(wider.query));
const widerSpectrum = replayThreeRouteSpectrum(widerQuery, undefined, { atMost: earlier.expected.optimum, potential: "suffix" });
assert.equal(widerSpectrum.status, "accepted");
assert.equal(widerSpectrum.objective, earlier.expected.optimum);
assert.equal(widerSpectrum.optimal_count, earlier.expected.optimal_count);
const widerWitness = findThreeRouteWitness(widerQuery, JSON.stringify(widerSpectrum.certificate));
assert.equal(widerWitness.status, "accepted");
assert.equal(widerWitness.verification.arcs_checked, 30);
assert.equal(read("holdout-witness.json"), canonical(widerWitness.witness));
assert.deepEqual(json("holdout-prices.json").prices, [[wider.gates[0], "1"]]);
const widerPrepared = prepareThreeRouteKernelInput(widerQuery, read("holdout-witness.json"), read("holdout-prices.json"));
assert.equal(widerPrepared.status, "prepared");
assert.equal(widerPrepared.lower_bound, earlier.expected.optimum);
assert.equal(widerPrepared.upper_bound, earlier.expected.optimum);
const holdout = { id: earlier.id, vertex_count: wider.query.vertex_count,
  witness_arcs: widerWitness.verification.arcs_checked, ...verifyPrepared("holdout-", widerPrepared) };

const [base, changed] = checked;
const prices = JSON.parse(base.pRaw);
const weakBounds = [["no_prices", [], expected.independent_minimum],
  ["first_gate_only", prices.prices.slice(0, 1), expected.only_first_price_lower_bound],
  ["second_gate_only", prices.prices.slice(1), expected.only_second_price_lower_bound]];
const bounds = Object.fromEntries(weakBounds.map(([name, keep, floor]) => {
  const result = prepareThreeRouteKernelInput(base.qRaw, base.wRaw, canonical({ ...prices, prices: keep }));
  assert.equal(result.status, "bounded");
  assert.equal(result.lower_bound, floor);
  assert.equal(result.upper_bound, expected.optimum);
  assert.equal(result.challenge_source, undefined);
  return [name, result];
}));
const oddSpace = base.qRaw.replace(',"vertex_count"', ', "vertex_count"');
const changedDigest = canonical({ ...JSON.parse(base.wRaw), query_sha256: hash(oddSpace) });
const rejections = {};
for (const [name, q, w, p, condition] of [
  ["stale_price_binding", changed.qRaw, changed.wRaw, base.pRaw, "price_query_digest_mismatch"],
  ["wrong_witness_cost", base.qRaw, canonical({ ...JSON.parse(base.wRaw), cost: "-9" }), base.pRaw, "valid_witness_required"],
  ["noncanonical_query", oddSpace, changedDigest, base.pRaw, "canonical_query_bytes_required"],
  ["duplicate_price", base.qRaw, base.wRaw, canonical({ ...prices, prices: [...prices.prices, prices.prices[0]] }),
    "duplicate_price_vertex"]
]) {
  const result = prepareThreeRouteKernelInput(q, w, p);
  assert.equal(result.status, "rejected");
  assert.equal(result.failure.condition, condition);
  rejections[name] = result.failure;
}
assert.equal(rejections.wrong_witness_cost.witness.failure.condition, "witness_cost");
const transplant = json("kernel-transplant-rejection.json");
assert.deepEqual(transplant, { status: "rejected", stage: "compare", native_exit: 1, accepted_packet: false });
assert.notEqual(base.prepared.challenge_sha256, changed.prepared.challenge_sha256);

console.log(JSON.stringify({ status: "replayed", suite_sha256,
  cases: [{ id: frozen.id, ...base.score, edited: changed.score }],
  holdout, controls: { bounds, rejections, transplant } }, null, 2));
