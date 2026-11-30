import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pointKey, unitDistanceGraph } from "../../../tools/cyclotomic-unit-distance.mjs";
import { coloringDimacs } from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "../g449/geometry.mjs";
import { candidate, freezeScope } from "../search-447.mjs";

const [directory, coordinates449, coreOutput] = process.argv.slice(2);
assert.ok(directory && coordinates449, "Expected the imported 448-vertex graphs and pinned G449 coordinates");
const receipt = JSON.parse(readFileSync(new URL("notebook-receipt.json", import.meta.url), "utf8"));
const graphRecords = receipt.cases.map(({ label, exactGraphSha256 }) => {
  const raw = readFileSync(join(directory, `${label}.json`), "utf8");
  assert.equal(sha256(raw), exactGraphSha256);
  const { denominator, points, edges } = JSON.parse(raw);
  assert.equal(denominator, 49);
  assert.ok(points.every(row => row.length === 12 && row.every(Number.isSafeInteger)));
  const integerPoints = points.map(row => row.map(BigInt));
  assert.equal(new Set(integerPoints.map(pointKey)).size, 448);
  return { label, points: integerPoints, edges };
});

function checkGraph(record) {
  const computed = unitDistanceGraph({ denominator: 49n, points: record.points });
  assert.deepEqual(computed, { vertices: 448, edges: record.edges });
}
for (const record of graphRecords) checkGraph(record);

const [a, b] = graphRecords;
const bKeys = new Set(b.points.map(pointKey));
const shared = a.points.filter(point => bKeys.has(pointKey(point)));
assert.equal(shared.length, receipt.sharedPoints);
const core = unitDistanceGraph({ denominator: 49n, points: shared });
const commonKeys = new Set(shared.map(pointKey));
function exchange(record) {
  const index = record.points.findIndex(point => !commonKeys.has(pointKey(point)));
  const coreEdges = record.edges.filter(([u, v]) => u !== index && v !== index).length;
  assert.equal(coreEdges, core.edges.length);
  return { label: record.label, vertex: index, neighbors: record.edges.length - coreEdges };
}

function vertexInvariant({ vertices, edges }) {
  const adjacency = Array.from({ length: vertices }, () => new Set());
  const triangles = Array(vertices).fill(0);
  for (const [u, v] of edges) {
    adjacency[u].add(v);
    adjacency[v].add(u);
  }
  for (const [u, v] of edges) {
    for (const w of adjacency[u]) {
      if (w > v && adjacency[v].has(w)) {
        triangles[u]++;
        triangles[v]++;
        triangles[w]++;
      }
    }
  }
  return adjacency.map((neighbors, v) => `${neighbors.size},${triangles[v]}`).sort().join(";");
}

const { coordinates, graph } = checkG449(readFileSync(coordinates449, "utf8"));
const scope = freezeScope(coordinates, graph);
const coreInvariant = vertexInvariant(core);
const matchingEdits = scope.cases.flatMap((edit, index) => {
  const instance = candidate(graph, scope, edit);
  return instance.edges.length === core.edges.length && vertexInvariant(instance) === coreInvariant ? [index] : [];
});
const orig449 = new Set(coordinates.points.map(pointKey));

if (coreOutput) {
  const query = { ...core, colors: 4, key: "graph-coloring/g448-shared-447" };
  writeFileSync(join(coreOutput, "shared-447.json"), JSON.stringify(query) + "\n", { flag: "wx" });
  writeFileSync(join(coreOutput, "shared-447.cnf"), coloringDimacs(query), { flag: "wx" });
}

assert.throws(() => checkGraph({ ...a, edges: a.edges.slice(1) }), assert.AssertionError);
const pairs = n => n * (n - 1) / 2;
console.log(JSON.stringify({
  status: "replayed-exact-geometry",
  notebookSha256: receipt.notebookSha256,
  graphs: graphRecords.map(({ label, points, edges }) =>
    ({ label, vertices: points.length, edges: edges.length, pairsChecked: pairs(points.length) })),
  sharedGraph: { vertices: core.vertices, edges: core.edges.length, pairsChecked: pairs(core.vertices) },
  exchanges: graphRecords.map(exchange),
  comparison: {
    exactSharedCoordinatesWithG449: shared.filter(point => orig449.has(pointKey(point))).length,
    frozenG449Edits: scope.cases.length,
    matchingEdgeAndVertexDegreeAndTriangleInvariants: matchingEdits
  },
  missingEdgeRejected: true
}, null, 2));
