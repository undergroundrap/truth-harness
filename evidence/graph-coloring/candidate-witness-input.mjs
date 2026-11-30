import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

import { unitDistanceGraph } from "../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
const argumentsList = process.argv.slice(2);
const donorMode = argumentsList[0] === "--donor";
const [coordinatePath, scopePath, repairLog, output] = donorMode ? argumentsList.slice(1) : argumentsList;
assert.ok(coordinatePath && scopePath && repairLog && output);
const { coordinates, graph } = checkG449(read(coordinatePath));
const scope = freezeScope(coordinates, graph);
const { cases: _cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopePath)), descriptor);
const raw = read(repairLog);
const repair = JSON.parse(raw);
assert.equal(repair.orderedCasesSha256, scope.orderedCasesSha256);
const selected = donorMode ? repair.donors[0] : repair.repairs[0];
assert.ok(selected);
let points, key, origin, instance;
if (donorMode) {
  assert.ok(Number.isSafeInteger(selected.removed) && selected.removed >= 0 && selected.removed < graph.vertices);
  assert.ok(Number.isSafeInteger(selected.sourceIndex) && scope.cases[selected.sourceIndex]);
  points = coordinates.points.filter((_, index) => index !== selected.removed);
  key = `graph-coloring/g449-deletion-${selected.removed}`;
  origin = { removed: selected.removed, sourceIndex: selected.sourceIndex, witnessLogSha256: sha256(raw) };
} else {
  assert.ok(Number.isSafeInteger(selected.index) && scope.cases[selected.index]);
  const caseEdit = scope.cases[selected.index];
  instance = candidate(graph, scope, caseEdit);
  const inserted = scope.insertions[caseEdit.insertion].point.map(BigInt);
  points = [...instance.originals.map(v => coordinates.points[v]), inserted];
  key = `graph-coloring/447-candidate-${selected.index}`;
  origin = { index: selected.index, edit: caseEdit, source: selected.source, witnessLogSha256: sha256(raw) };
}
assert.match(selected.witness, /^[0-3]+$/u);
const witness = Array.from(selected.witness, Number);
const independent = unitDistanceGraph({ points, denominator: coordinates.denominator });
if (instance) {
  assert.equal(independent.vertices, instance.vertices);
  assert.deepEqual(independent.edges, instance.edges);
}
assert.ok(checkColoring({ ...independent, colors: 4 }, witness));
const checked = { key, ...independent, colors: 4, witness, [donorMode ? "donor" : "candidate"]: origin,
  exactPairs: points.length * (points.length - 1) / 2 };
writeFileSync(output, JSON.stringify(checked) + "\n", { flag: "wx" });
console.log(JSON.stringify({ key, vertices: checked.vertices, edges: checked.edges.length,
  exactPairs: checked.exactPairs, proofInputSha256: sha256(JSON.stringify(checked) + "\n") }));
