import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { pointKey, unitDistanceGraph } from "../../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, completeColorNeighborhood } from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "../g449/geometry.mjs";

const read = path => readFileSync(path, "utf8");
const local = file => new URL(file, import.meta.url);
const [directory, coords449] = process.argv.slice(2);
assert.ok(directory && coords449, "Expected the imported 448-vertex graphs and pinned G449 coordinates");
const plan = JSON.parse(read(local("shared-447-plan.json")));
const reuse = JSON.parse(read(local("shared-447-reuse-plan.json")));
const { cases } = JSON.parse(read(local("notebook-receipt.json")));
const [a, b] = cases.map(({ label, exactGraphSha256 }) => {
  const raw = read(join(directory, `${label}.json`));
  assert.equal(sha256(raw), exactGraphSha256);
  return JSON.parse(raw).points;
});
const bKeys = new Set(b.map(pointKey));
const shared = a.filter(point => bKeys.has(pointKey(point)));
const core = unitDistanceGraph({ denominator: 49n, points: shared.map(point => point.map(BigInt)) });
const query = { ...core, colors: 4, key: plan.key };
assert.equal(sha256(JSON.stringify(query) + "\n"), plan.labeledGraphSha256);

const { coordinates } = checkG449(read(coords449));
const source = read(local("../witness-reuse/donor-rotations.json"));
assert.equal(sha256(source), reuse.donorsSha256);
const { donors } = JSON.parse(source);
assert.equal(donors.length, 7);
const projections = donors.map(({ removed, turns, witness }) => {
  const donorPoints = coordinates.points.filter((_, v) => v !== removed);
  const donorGraph = unitDistanceGraph({ denominator: 49n, points: donorPoints });
  const colors = Array.from(witness, Number);
  assert.ok(checkColoring({ ...donorGraph, colors: 4 }, colors));
  const values = new Map(donorPoints.map((point, i) => [pointKey(point), colors[i]]));
  const partial = shared.map(point => values.get(pointKey(point)) ?? -1);
  return { turns, removed, partial, retainedColors: partial.filter(color => color !== -1).length };
});

const attempts = reuse.radii.flatMap(radius => projections.map(({ turns, removed, retainedColors, partial }) => {
  const completion = completeColorNeighborhood(query, partial, reuse.nodesPerAttempt, radius);
  if (!completion) return { turns, removed, retainedColors, radius, status: "unresolved" };
  assert.ok(checkColoring(query, completion.witness));
  return { turns, removed, retainedColors, radius, status: "four-coloring-checked",
    nodes: completion.nodes, released: completion.neighborhoodVertices, witness: completion.witness.join("") };
}));

console.log(JSON.stringify({
  key: plan.key, graphSha256: plan.labeledGraphSha256, donorsSha256: reuse.donorsSha256,
  witnesses: attempts.filter(record => record.status === "four-coloring-checked").length,
  attempts
}, null, 2));
