import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { multiplyByZetaPower, pointKey } from "../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
const order = values => values.slice().sort((a, b) => a - b);
const editKey = (insert, remove) => [insert, ...order(remove)].join(",");

function checkAutomorphism(graph, labels) {
  assert.equal(labels.length, graph.vertices);
  assert.ok(labels.every(v => Number.isSafeInteger(v) && v >= 0 && v < graph.vertices));
  assert.equal(new Set(labels).size, graph.vertices, "Vertex rotation must be a permutation");
  const edges = new Set(graph.edges.map(edge => order(edge).join(",")));
  assert.ok(graph.edges.every(edge => edges.has(order(edge.map(v => labels[v])).join(","))),
    "Vertex rotation must preserve every edge");
}

export function checkedG449Rotations(coordinates, graph) {
  const points = new Map(coordinates.points.map((point, index) => [pointKey(point), index]));
  const permutations = Array.from({ length: 7 }, (_, turns) => {
    const labels = coordinates.points.map(point => points.get(pointKey(multiplyByZetaPower(point, 6 * turns))));
    checkAutomorphism(graph, labels);
    return labels;
  });
  const wrong = permutations[1].slice();
  [wrong[0], wrong[1]] = [wrong[1], wrong[0]];
  assert.throws(() => checkAutomorphism(graph, wrong), /preserve every edge/u);
  return permutations;
}

function rotations(coordinates, graph, scope) {
  const proposed = scope.insertions.map(({ point }) => point.map(BigInt));
  const insertions = new Map(proposed.map((point, index) => [pointKey(point), index]));
  const edits = new Map(scope.cases.map(({ insertion, remove }, index) => [editKey(insertion, remove), index]));
  const rotations = checkedG449Rotations(coordinates, graph).map((labels, turns) => {
    const transform = point => pointKey(multiplyByZetaPower(point, 6 * turns));
    const newPoints = proposed.map(point => insertions.get(transform(point)));
    const targets = scope.cases.map(({ insertion, remove }) =>
      edits.get(editKey(newPoints[insertion], remove.map(v => labels[v]))));
    return { labels, targets };
  });
  const representatives = scope.cases.map((_, index) =>
    Math.min(...rotations.map(({ targets }) => targets[index]).filter(target => target !== undefined)));
  for (const [index, representative] of representatives.entries()) {
    assert.equal(representatives[representative], representative);
    for (const { targets } of rotations) {
      const target = targets[index];
      if (target !== undefined) assert.equal(representatives[target], representative);
    }
  }
  return { rotations, representatives };
}

function replayRotations([coordinatePath, scopePath, ...args]) {
  const witnessPath = args[0] === "--witnesses" ? args[1] : undefined;
  const witnessPaths = witnessPath ? args.slice(2) : args;
  assert.ok(coordinatePath && scopePath, "Expected a pinned coordinate file, frozen scope and witness lists");
  const { coordinates, graph } = checkG449(read(coordinatePath));
  const scope = freezeScope(coordinates, graph);
  const { cases, ...descriptor } = scope;
  assert.deepEqual(JSON.parse(read(scopePath)), descriptor);
  const { rotations: transforms, representatives } = rotations(coordinates, graph, scope);
  const instances = cases.map(edit => candidate(graph, scope, edit));
  const direct = new Map();
  const inputs = witnessPaths.map(path => {
    const raw = read(path);
    const doc = JSON.parse(raw);
    if (!Array.isArray(doc)) assert.equal(doc.orderedCasesSha256, scope.orderedCasesSha256);
    const records = Array.isArray(doc) ? doc : doc.repairs ?? doc.witnesses;
    assert.ok(Array.isArray(records));
    for (const { index, witness } of records) {
      assert.ok(Number.isSafeInteger(index) && index >= 0 && index < instances.length);
      assert.match(witness, /^[0-3]+$/u);
      const colors = Array.from(witness, Number);
      assert.ok(checkColoring(instances[index], colors), "Source witness fails against the exact candidate graph");
      if (!direct.has(index)) direct.set(index, colors);
    }
    return { sha256: sha256(raw), records: records.length };
  });
  const transferred = new Map();
  for (const [index, colors] of direct) {
    const original = instances[index];
    for (const [turns, { labels, targets }] of transforms.entries()) {
      const target = targets[index];
      if (target === undefined || direct.has(target) || transferred.has(target)) continue;
      const mapped = new Map(original.originals.map((v, i) => [labels[v], colors[i]]));
      const witness = [...instances[target].originals.map(v => mapped.get(v)), colors.at(-1)];
      assert.ok(checkColoring(instances[target], witness), "Rotated witness fails against the exact candidate graph");
      transferred.set(target, { index: target, source: index, turns, witness: witness.join("") });
    }
  }
  const all = new Set([...direct.keys(), ...transferred.keys()]);
  const classes = [...new Set(representatives)];
  const excludedClasses = new Set([...all].map(index => representatives[index]));
  const unresolvedRepresentatives = classes.filter(index => !excludedClasses.has(index));
  if (witnessPath) {
    const witnesses = order([...all]).map(index => ({ index,
      witness: direct.has(index) ? direct.get(index).join("") : transferred.get(index).witness }));
    writeFileSync(witnessPath, JSON.stringify({ orderedCasesSha256: scope.orderedCasesSha256, witnesses }, null, 2) + "\n",
      { flag: "wx" });
  }
  console.log(JSON.stringify({ orderedCasesSha256: scope.orderedCasesSha256, inputs,
    cases: cases.length, rotationalClasses: classes.length, changedPermutationRejected: true,
    directlyChecked: order([...direct.keys()]), transferred: [...transferred.values()].sort((a, b) => a.index - b.index),
    excludedCases: all.size, unresolvedCases: cases.length - all.size,
    excludedClasses: excludedClasses.size, unresolvedRepresentatives,
    representativesSha256: sha256(JSON.stringify(representatives)) }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  replayRotations(process.argv.slice(2));
}
