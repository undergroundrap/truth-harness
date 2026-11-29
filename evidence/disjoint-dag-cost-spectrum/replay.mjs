import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayDisjointDagSpectrum } from "../../tools/disjoint-dag-cost-spectrum.mjs";

const rawSuite = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(rawSuite).digest("hex");
assert.equal(suite_sha256, "9d12c3e9ec95d2e9c01b72fb8be7cd02c4e745f299b1b3a0dc06db535c26aed3");
const suite = JSON.parse(rawSuite);
const queryOf = ({ vertex_count, sources, targets, edges }) =>
  JSON.stringify({ schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0", vertex_count, sources, targets, edges });
const buckets = ["independent", "first_collision", "disjoint"];

function ensure(row, cost, change) {
  const next = (row.get(cost) ?? 0n) + change;
  if (next === 0n) row.delete(cost);
  else row.set(cost, next);
}
const encode = row => [...row].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  .map(([cost, count]) => [String(cost), String(count)]);

function exhaustive({ vertex_count, sources, targets, edges }) {
  const exits = Array.from({ length: vertex_count }, () => []);
  for (const [from, to, cost] of edges) exits[from].push([to, BigInt(cost)]);
  const routes = (vertex, target) => {
    if (vertex === target) return [{ path: [target], cost: 0n }];
    return exits[vertex].flatMap(([next, fee]) => routes(next, target).map(({ path, cost }) =>
      ({ path: [vertex, ...path], cost: fee + cost })));
  };
  const [left, right] = sources.map((source, label) => routes(source, targets[label]));
  const all = new Map();
  const disjoint = new Map();
  const first = new Map();
  for (const a of left) for (const b of right) {
    const cost = a.cost + b.cost;
    ensure(all, cost, 1n);
    const common = a.path.find(vertex => b.path.includes(vertex));
    if (common === undefined) ensure(disjoint, cost, 1n);
    else {
      if (!first.has(common)) first.set(common, new Map());
      ensure(first.get(common), cost, 1n);
    }
  }
  return { independent: encode(all), disjoint: encode(disjoint),
    first_collision: [...first].sort(([a], [b]) => a - b).map(([key, row]) => [key, encode(row)]),
    individual_paths: [left.length, right.length], route_pairs: left.length * right.length };
}

function run(problem) {
  const raw = queryOf(problem);
  const result = replayDisjointDagSpectrum(raw);
  assert.equal(result.status, "accepted");
  const certificate = JSON.stringify(result.certificate);
  const replay = replayDisjointDagSpectrum(raw, certificate);
  assert.deepEqual(replay, result);
  const oracle = exhaustive(problem);
  for (const field of buckets) {
    assert.deepEqual(replay.certificate[field], oracle[field]);
  }
  return { replay, certificate_bytes: Buffer.byteLength(certificate), oracle };
}

const cases = suite.cases.map(problem => {
  const measured = run(problem);
  for (const field of buckets) {
    if (problem.expected[field]) assert.deepEqual(measured.replay.certificate[field], problem.expected[field]);
  }
  if (problem.expected.optimum) assert.equal(measured.replay.objective, problem.expected.optimum);
  if (problem.expected.count) assert.equal(measured.replay.pair_count, problem.expected.count);
  if (!problem.expected.swapped) return { id: problem.id, ...measured };

  const swapped = run({ ...problem, targets: problem.targets.slice().reverse() });
  assert.deepEqual(swapped.replay.certificate.disjoint, problem.expected.swapped);
  const determinant = new Map();
  for (const [cost, count] of measured.replay.certificate.independent) ensure(determinant, BigInt(cost), BigInt(count));
  for (const [cost, count] of swapped.replay.certificate.independent) ensure(determinant, BigInt(cost), -BigInt(count));
  const determinant_spectrum = encode(determinant);
  assert.deepEqual(determinant_spectrum, problem.expected.determinant);
  return { id: problem.id, ...measured, swapped, determinant_spectrum };
});

const { all_collide, bigint, limited_support } = suite.controls;
const find = id => suite.cases.find(problem => problem.id === id);
const blocked = find(all_collide.base);
const blockedEdges = blocked.edges.filter(([from, to]) =>
  all_collide.keep_vertices.includes(from) && all_collide.keep_vertices.includes(to));
const noPairs = run({ ...blocked, edges: blockedEdges });
assert.equal(noPairs.replay.conclusion, "infeasible");
assert.equal(noPairs.replay.pair_count, "0");

const large = find(bigint.base);
const shifted = large.edges.map(([from, to, cost]) => [from, to,
  from === large.sources[0] ? String(BigInt(cost) + BigInt(bigint.shift_from_first_source)) : cost]);
const largeCosts = run({ ...large, edges: shifted });
assert.equal(largeCosts.replay.objective, bigint.optimum);
const limited = replayDisjointDagSpectrum(queryOf(find(limited_support.base)), undefined,
  { termBudget: limited_support.term_budget });
assert.equal(limited.status, "limited");
assert.equal(limited.reason, "term_budget");
assert.equal(limited.conclusion, undefined);

const base = suite.cases[0];
const raw = queryOf(base);
const certificate = cases[0].replay.certificate;
const wrongCount = structuredClone(certificate.disjoint);
wrongCount[0][1] = "2";
const controls = {
  wrong_digest: [raw, { ...certificate, query_sha256: "0".repeat(64) }, "query_digest_mismatch"],
  false_coefficient: [raw, { ...certificate, disjoint: wrongCount }, "spectrum_mismatch", "disjoint"],
  missing_first_collision: [raw, { ...certificate, first_collision: certificate.first_collision.slice(1) },
    "spectrum_mismatch", "first_collision"],
  backwards_arc: [queryOf({ ...base, edges: [...base.edges, [6, 2, "0"]] }), undefined, "invalid_topological_arc"],
  duplicate_arc: [queryOf({ ...base, edges: [...base.edges, base.edges[0]] }), undefined, "duplicate_arc"]
};
const rejections = Object.fromEntries(suite.controls.rejections.map(name => {
  const [query, packet, condition, field] = controls[name];
  const checked = replayDisjointDagSpectrum(query, packet && JSON.stringify(packet));
  assert.equal(checked.status, "rejected");
  assert.equal(checked.failure.condition, condition);
  if (field) assert.equal(checked.failure.field, field);
  return [name, checked];
}));
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases,
  controls: { all_collide: noPairs, bigint: largeCosts, limited }, rejections }, null, 2));
