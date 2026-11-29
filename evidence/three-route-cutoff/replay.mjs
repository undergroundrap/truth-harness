import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayThreeRouteSpectrum } from "../../tools/three-route-spectrum.mjs";

const bytes = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(suite_sha256, "0fcff17bcb87c4e07fb40bcfc55de74914d1b1aab3342277be0a3ad81b666d26");
const suite = JSON.parse(bytes);

function queryOf({ vertex_count, sources, targets, edges, decoys }) {
  const expanded = [...edges];
  if (decoys) {
    for (let index = 0; index < decoys.count; index++) {
      const vertex = decoys.first_vertex + index;
      expanded.push([decoys.source, vertex, String(decoys.first_cost + index), decoys.mask]);
      expanded.push([vertex, decoys.target, "0", decoys.mask]);
    }
  }
  return { schema_version: "truth-harness.three-route-spectrum.v0", vertex_count, sources, targets, edges: expanded };
}

function spectra({ independent, first_collision, disjoint }) {
  return { independent, first_collision, disjoint };
}

function compare(query, atMost, oracle, termBudget) {
  const raw = JSON.stringify(query);
  const options = { atMost, termBudget };
  const replay = replayThreeRouteSpectrum(raw, undefined, options);
  assert.equal(replay.status, "accepted", JSON.stringify(replay));
  assert.deepEqual(spectra(replay.certificate), spectra(oracle));
  const cert = JSON.stringify(replay.certificate);
  assert.deepEqual(replayThreeRouteSpectrum(raw, cert, { termBudget }), replay);
  return { certificate_bytes: Buffer.byteLength(cert), frontier_work: oracle.work, replay };
}

function compareMany(requests) {
  return JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
    encoding: "utf8", input: JSON.stringify(requests), maxBuffer: 8 * 1024 * 1024
  }));
}

const frozenRequests = suite.cases.map(problem => ({
  query: queryOf(problem), cutoffs: problem.cutoffs, enumerate_paths: true
}));
const damagedMaskRequest = structuredClone(frozenRequests[2]);
damagedMaskRequest.query.edges = damagedMaskRequest.query.edges.map(([from, to, cost]) => [from, to, cost, 7]);
damagedMaskRequest.cutoffs = [suite.cases[2].expected.relaxed_cutoff];
const [first, second, third, relaxedOracle] = compareMany([...frozenRequests, damagedMaskRequest]);

const cases = [first, second, third].map((oracle, index) => {
  const { query, cutoffs } = frozenRequests[index];
  const { id, expected } = suite.cases[index];
  assert.deepEqual(spectra(oracle.full), spectra(oracle.exhaustive));
  const full = compare(query, undefined, oracle.full);
  assert.equal(full.replay.triple_count, expected.full_count);
  assert.deepEqual(full.replay.certificate.first_collision, expected.first_collision);
  if (expected.disjoint) assert.deepEqual(full.replay.certificate.disjoint, expected.disjoint);
  if (expected.optimum) assert.equal(full.replay.objective, expected.optimum);
  const capped = cutoffs.map((cap, index) => {
    const comparison = compare(query, cap, oracle.cutoffs[index]);
    assert.equal(comparison.replay.triple_count_at_or_below, expected.cutoff_counts[index]);
    if (expected.cutoff_counts[index] === "0") {
      assert.equal(comparison.replay.lower_bound, String(BigInt(cap) + 1n));
    }
    return comparison;
  });
  return { id, exhaustive_paths_per_route: oracle.exhaustive.path_counts, full, capped };
});

const signed = cases[1].capped[3];
const tight = signed.replay.work.peak_support;
assert.ok(tight < cases[1].full.replay.work.peak_support);
const signedRaw = JSON.stringify(frozenRequests[1].query);
const underBudget = replayThreeRouteSpectrum(signedRaw, undefined, { termBudget: tight });
assert.equal(underBudget.status, "limited");
assert.equal(underBudget.reason, "term_budget");
const bounded = compare(frozenRequests[1].query, "-8", second.cutoffs[3], tight);
assert.equal(bounded.replay.objective, "-8");
const relaxed = compare(damagedMaskRequest.query, damagedMaskRequest.cutoffs[0], relaxedOracle.cutoffs[0]);
assert.equal(relaxed.replay.objective, suite.cases[2].expected.relaxed_optimum);
assert.equal(cases[2].capped[1].replay.triple_count_at_or_below, "0");

const simultaneous = cases[0].capped[2].replay.certificate;
const maskRelocated = {
  ...simultaneous, first_collision: simultaneous.first_collision.map(([v, mask, row]) => [v, mask === 7 ? 3 : mask, row])
};
const extraTerm = { ...simultaneous, disjoint: [...simultaneous.disjoint, ["4", "1"]] };
const raw = JSON.stringify(frozenRequests[0].query);
const rejections = {};
for (const [name, packet, options, failure] of [
  ["simultaneous_mislabeled_as_pair", maskRelocated, {}, { condition: "spectrum_mismatch", field: "first_collision" }],
  ["coefficient_above_cutoff", extraTerm, {}, { condition: "spectrum_mismatch", field: "disjoint" }],
  ["wrong_cutoff", simultaneous, { atMost: "4" }, { condition: "cost_ceiling_mismatch" }],
  ["changed_mask_query", relaxed.replay.certificate, {}, { condition: "query_digest_mismatch" }]
]) {
  const submittedQuery = name === "changed_mask_query" ? JSON.stringify(frozenRequests[2].query) : raw;
  const rejected = replayThreeRouteSpectrum(submittedQuery, JSON.stringify(packet), options);
  assert.equal(rejected.status, "rejected");
  assert.deepEqual(rejected.failure, failure);
  rejections[name] = failure;
}

let rng = 0x71a9fd30;
function random(upper) {
  rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
  return Math.floor(rng / 2 ** 32 * upper);
}
const auditQueries = Array.from({ length: 192 }, (_, index) => {
  const vertex_count = 6 + random(3);
  const arcs = new Map();
  function register(from, to, mask) {
    const key = from * vertex_count + to;
    const arc = arcs.get(key);
    if (arc) arc[3] |= mask;
    else arcs.set(key, [from, to, String(random(13) - 6), mask]);
  }
  for (let from = 0; from < vertex_count; from++) {
    for (let to = from + 1; to < vertex_count; to++) {
      if (random(3)) register(from, to, 1 + random(7));
    }
  }
  const lanes = [0, 1, 2];
  const sources = index % 4 === 0 ? lanes.map(() => random(vertex_count - 1)) : lanes;
  const targets = sources.map((source, lane) => {
    if (index % 4 === 0) return source + random(vertex_count - source);
    if (index % 4 === 1) return vertex_count - 1;
    return vertex_count - 3 + lane;
  });
  if (index % 4 !== 0) {
    for (const lane of lanes) {
      const source = sources[lane], target = targets[lane];
      register(source, target, 1 << lane);
      const middle = source + 1 + random(target - source - 1);
      register(source, middle, 1 << lane);
      register(middle, target, 1 << lane);
    }
  }
  const query = queryOf({ vertex_count, edges: [...arcs.values()], sources, targets });
  return { query, cutoffs: ["-5", "0", "4"], enumerate_paths: true };
});
const auditOracle = compareMany(auditQueries);
let total_tuples = 0, positive_cases = 0;
for (const [index, { query, cutoffs }] of auditQueries.entries()) {
  const oracle = auditOracle[index];
  assert.deepEqual(spectra(oracle.full), spectra(oracle.exhaustive));
  total_tuples += oracle.exhaustive.path_counts.reduce((a, b) => a * b);
  const full = compare(query, undefined, oracle.full);
  if (full.replay.triple_count !== "0") positive_cases++;
  for (const [k, cap] of cutoffs.entries()) compare(query, cap, oracle.cutoffs[k]);
}

console.log(JSON.stringify({
  status: "replayed", suite_sha256, cases, controls: { limited_full: underBudget, bounded, relaxed }, rejections,
  independent_audit: { cases: auditQueries.length, total_tuples, positive_cases, capped_comparisons: 3 * auditQueries.length }
}, null, 2));
