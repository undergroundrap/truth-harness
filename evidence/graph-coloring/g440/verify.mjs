import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parseK21, unitDistanceGraph } from "../../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, coloringDimacs } from "../../../tools/graph-coloring-proof.mjs";
import { parseDimacs, sha256 } from "../../../tools/rup-proof.mjs";

const [directory] = process.argv.slice(2);
assert.ok(directory, "Pass the pinned G440 author checkout");
const sourceCommit = "7905e11454634fe148e229e5f3a0ec4c0ee456e9";
const coordinatesSha256 = "ec96c3a0a527cbe0ee184fc6b1e7b9b6654f363f0ebb485ba36595beedaa6b52";
const publishedFormulaSha256 = "bc323ec4c1dc95753e02b3e2141e136b5471b4c3a939114f2806705309843fae";
const rawCoordinates = readFileSync(join(directory, "G440.k21"), "utf8");
const rawFormula = readFileSync(join(directory, "G440_k4.cnf"), "utf8");
assert.equal(sha256(rawCoordinates), coordinatesSha256);
assert.equal(sha256(rawFormula), publishedFormulaSha256);
const coordinates = parseK21(rawCoordinates);
assert.equal(coordinates.denominator, 49n);
const graph = unitDistanceGraph(coordinates);
assert.equal(graph.vertices, 440);
assert.equal(graph.edges.length, 2099);
assert.ok(checkColoring({ ...graph, colors: 5 }, coordinates.witness));
const [first, second] = graph.edges[0];
const changed = coordinates.witness.slice();
changed[second] = changed[first];
assert.equal(checkColoring({ ...graph, colors: 5 }, changed), false);

const anchor = [113, 268, 347];
const edges = new Set(graph.edges.map(edge => edge.join(",")));
for (const [i, left] of anchor.entries()) {
  for (const right of anchor.slice(i + 1)) assert.ok(edges.has(`${left},${right}`));
}
const unanchored = parseDimacs(coloringDimacs({ ...graph, colors: 4 }));
const units = anchor.map((vertex, color) => [vertex * 4 + color + 1]);
const formula = [...unanchored.formula, ...units];
const rebuilt = `p cnf ${unanchored.variableCount} ${formula.length}\n` +
  formula.map(clause => clause.join(" ") + " 0\n").join("");
assert.equal(sha256(rebuilt), publishedFormulaSha256, "Exact graph and triangle do not reproduce the published formula");
console.log(JSON.stringify({
  key: "graph-coloring/g440",
  status: "upper-bound-and-formula-replayed",
  sourceCommit,
  coordinatesSha256,
  vertices: graph.vertices,
  edges: graph.edges.length,
  pairsChecked: graph.vertices * (graph.vertices - 1) / 2,
  upperBound: 5,
  invalidColoringRejected: true,
  fourColorFormula: { variables: unanchored.variableCount, clauses: formula.length,
    triangle: anchor, exactBytes: true, sha256: publishedFormulaSha256 },
  fourColorRefutation: "author-reported"
}, null, 2));
