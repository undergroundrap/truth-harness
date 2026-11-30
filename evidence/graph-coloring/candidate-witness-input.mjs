import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

import { unitDistanceGraph } from "../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
const [coordinatePath, scopePath, repairLog, output] = process.argv.slice(2);
assert.ok(coordinatePath && scopePath && repairLog && output);
const { coordinates, graph } = checkG449(read(coordinatePath));
const scope = freezeScope(coordinates, graph);
const { cases: _cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopePath)), descriptor);
const raw = read(repairLog);
const repair = JSON.parse(raw);
assert.equal(repair.orderedCasesSha256, scope.orderedCasesSha256);
const selected = repair.repairs[0];
assert.ok(selected && Number.isSafeInteger(selected.index) && scope.cases[selected.index]);
const caseEdit = scope.cases[selected.index];
const instance = candidate(graph, scope, caseEdit);
const witness = Array.from(selected.witness, Number);
assert.ok(checkColoring(instance, witness));
const inserted = scope.insertions[caseEdit.insertion].point.map(BigInt);
const points = [...instance.originals.map(v => coordinates.points[v]), inserted];
const independent = unitDistanceGraph({ points, denominator: coordinates.denominator });
assert.equal(independent.vertices, instance.vertices);
assert.deepEqual(independent.edges, instance.edges);
const key = `graph-coloring/447-candidate-${selected.index}`;
const checked = { key, ...independent, colors: instance.colors, witness,
  candidate: { index: selected.index, edit: caseEdit, source: selected.source, witnessLogSha256: sha256(raw) },
  exactPairs: points.length * (points.length - 1) / 2 };
writeFileSync(output, JSON.stringify(checked) + "\n", { flag: "wx" });
console.log(JSON.stringify({ key, vertices: checked.vertices, edges: checked.edges.length,
  exactPairs: checked.exactPairs, proofInputSha256: sha256(JSON.stringify(checked) + "\n") }));
