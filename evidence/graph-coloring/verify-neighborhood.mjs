import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const key = "graph-coloring-neighborhood/g449-672-edits";
const [coordinatePath, scopePath, witnessPath] = process.argv.slice(2);
assert.ok(coordinatePath && scopePath && witnessPath, "Expected pinned coordinates, the frozen scope, and an explicit coloring for every edit");
const { coordinates, graph } = checkG449(readFileSync(coordinatePath, "utf8"));
const scope = freezeScope(coordinates, graph);
const { cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(readFileSync(scopePath, "utf8")), descriptor);
const raw = readFileSync(witnessPath, "utf8");
const evidence = JSON.parse(raw);
assert.equal(evidence.orderedCasesSha256, scope.orderedCasesSha256);
assert.equal(evidence.witnesses.length, cases.length, "Every frozen edit needs one coloring");

function verify(index, record) {
  assert.equal(record.index, index, "Colorings must occur once in frozen case order");
  assert.match(record.witness, /^[0-3]{447}$/u);
  const instance = candidate(graph, scope, cases[index]);
  assert.ok(checkColoring(instance, Array.from(record.witness, Number)), `Invalid proper coloring for edit ${index}`);
}

for (const [index, record] of evidence.witnesses.entries()) verify(index, record);
const first = candidate(graph, scope, cases[0]);
const altered = [...evidence.witnesses[0].witness];
const [u, v] = first.edges[0];
altered[v] = altered[u];
assert.throws(() => verify(0, { index: 0, witness: altered.join("") }), /Invalid proper coloring/u);
assert.throws(() => verify(0, evidence.witnesses[1]), /frozen case order/u);

console.log(JSON.stringify({ key, status: "replayed", orderedCasesSha256: scope.orderedCasesSha256,
  witnessesSha256: sha256(raw), cases: cases.length, properFourColorings: evidence.witnesses.length,
  unresolved: 0, changedColorRejected: true, reorderedWitnessRejected: true }, null, 2));
