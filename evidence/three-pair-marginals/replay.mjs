import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayDisjointDagSpectrum } from "../../tools/disjoint-dag-cost-spectrum.mjs";

const raw = readFileSync(new URL("suite.json", import.meta.url));
const suite_sha256 = createHash("sha256").update(raw).digest("hex");
assert.equal(suite_sha256, "cc70a9d9ad03704c2d6bdbf12850529420160f064872352a12892d4c14c5f2d4");
const suite = JSON.parse(raw);
const { pairs, route_costs } = suite;
const sources = [0, 1, 2], targets = [9, 10, 11];

function graph(opposite) {
  const chosen = sources.map(source => [0, 1].map(() => [source]));
  for (const [index, [i, j]] of pairs.entries()) {
    for (const first of [0, 1]) {
      const forbidden = opposite[index] ? first : 1 - first;
      const vertex = 3 + index * 2 + first;
      chosen[i][first].push(vertex);
      chosen[j][forbidden].push(vertex);
    }
  }
  const masks = chosen.map((choices, commodity) => choices.flatMap(path => {
    path.push(targets[commodity]);
    return path.slice(1).map((to, i) => [path[i], to, i === 0 ? route_costs[commodity] : "0"]);
  }));
  return { vertex_count: 12, sources, targets, masks, chosen };
}

function pairCertificate(instance, [a, b]) {
  const model = { schema_version: "truth-harness.disjoint-dag-cost-spectrum.v0",
    vertex_count: instance.vertex_count, sources: [sources[a], sources[b]], targets: [targets[a], targets[b]],
    edges: [...instance.masks[a], ...instance.masks[b]] };
  const query = JSON.stringify(model);
  const result = replayDisjointDagSpectrum(query);
  assert.equal(result.status, "accepted");
  const certificate = JSON.stringify(result.certificate);
  assert.deepEqual(replayDisjointDagSpectrum(query, certificate), result);
  const { independent, first_collision, disjoint } = result.certificate;
  return { independent, first_collision, disjoint };
}

const cases = suite.cases.map(frozen => {
  const instance = graph(frozen.opposite);
  const checked_pairs = pairs.map(pair => pairCertificate(instance, pair));
  assert.deepEqual(checked_pairs.map(pair => pair.disjoint), suite.expected_pair_disjoint);
  const compatibility = pairs.map(([a, b]) => [0, 1].map(i => [0, 1].map(j =>
    instance.chosen[a][i].every(vertex => !instance.chosen[b][j].includes(vertex)))));
  for (const [index, relation] of compatibility.entries()) {
    assert.deepEqual(relation, [0, 1].map(i => [0, 1].map(j => (i !== j) === frozen.opposite[index])));
  }
  const [xy, xz, yz] = frozen.opposite;
  const consistent = (xy !== xz) === yz;
  const triples = consistent ? [0, 1].map(bit => [bit, bit ^ Number(xy), bit ^ Number(xz)]) : [];
  assert.deepEqual(triples, frozen.expected.triples);
  const cost = route_costs.reduce((sum, value) => sum + BigInt(value), 0n);
  const cost_spectrum = consistent ? [[String(cost), String(triples.length)]] : [];
  assert.deepEqual(cost_spectrum, frozen.expected.cost_spectrum);
  const oracle = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("oracle.py", import.meta.url))], {
    encoding: "utf8", input: JSON.stringify({ ...instance, cutoff: suite.controls.truncated_before_cost })
  }));
  assert.deepEqual(oracle.triples, triples);
  assert.deepEqual(oracle.cost_spectrum, cost_spectrum);
  assert.deepEqual(oracle.restricted_paths, [2, 2, 2]);
  assert.ok(oracle.unrestricted_paths.some((count, index) => count > oracle.restricted_paths[index]));
  assert.equal(oracle.below_cutoff, 0);
  return { id: frozen.id, checked_pairs, compatibility, triples, triple_count: triples.length, cost_spectrum, oracle };
});
assert.deepEqual(cases[0].checked_pairs, cases[1].checked_pairs);
assert.notDeepEqual(cases[0].cost_spectrum, cases[1].cost_spectrum);
console.log(JSON.stringify({ status: "replayed", suite_sha256, cases,
  controls: { equal_pair_spectra: true, equal_pair_collision_buckets: true, mixed_full_union_paths: true } }, null, 2));
