import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pointKey, subtractPoints, unitNeighbors } from "../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, coloringDimacs } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";

const planRaw = readFileSync(new URL("./research-plan.json", import.meta.url), "utf8");
const planSha256 = "f17a37589632decc485cd4488f12a1ff2a276531a0aa3902d27f532e5f15b83a";
assert.equal(sha256(planRaw), planSha256);
const plan = JSON.parse(planRaw);
const colors = 4;
const solverArgs = ["--quiet", "--forcephase", "--scorefactor=950", "--sat"];

function comparePoints(left, right) {
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

function triples(pool) {
  return pool.flatMap((a, i) => pool.slice(i + 1).flatMap((b, offset) =>
    pool.slice(i + offset + 2).map(c => [a, b, c].sort((u, v) => u - v))));
}

function freezeScope(coordinates, graph) {
  const { points } = coordinates;
  const directions = new Map();
  const degrees = Array.from({ length: graph.vertices }, () => 0);
  for (const [u, v] of graph.edges) {
    degrees[u]++;
    degrees[v]++;
    const forward = subtractPoints(points[v], points[u]);
    const backward = forward.map(x => -x);
    directions.set(pointKey(forward), forward);
    directions.set(pointKey(backward), backward);
  }

  const oldPoints = new Set(points.map(pointKey));
  const byPoint = new Map();
  for (const p of points) {
    for (const d of directions.values()) {
      const point = p.map((value, i) => value + d[i]);
      const key = pointKey(point);
      if (oldPoints.has(key)) continue;
      const entry = byPoint.get(key);
      if (entry) entry.directionNeighbors++;
      else byPoint.set(key, { point, directionNeighbors: 1 });
    }
  }
  const inDegreeOrder = degrees.map((_, v) => v).sort((a, b) => degrees[a] - degrees[b] || a - b);
  const insertions = [...byPoint.values()].sort((a, b) =>
    b.directionNeighbors - a.directionNeighbors || comparePoints(a.point, b.point)
  ).slice(0, 12).map(({ point, directionNeighbors }) => {
    const neighbors = unitNeighbors(coordinates, point);
    assert.ok(neighbors.length >= directionNeighbors);
    const adjacent = new Set(neighbors);
    const chosenNeighbors = inDegreeOrder.filter(v => adjacent.has(v)).slice(0, 4);
    const chosenNonneighbors = inDegreeOrder.filter(v => !adjacent.has(v)).slice(0, 4);
    const pool = [...chosenNeighbors, ...chosenNonneighbors];
    assert.equal(pool.length, 8);
    return { point: point.map(String), directionNeighbors, neighbors, pool };
  });
  const deletions = insertions.map(insertion => triples(insertion.pool));
  const cases = Array.from({ length: 56 }, (_, j) => deletions.map((choices, i) =>
    ({ insertion: i, remove: choices[j] }))).flat();
  assert.equal(cases.length, plan.neighborhood.scheduledCases);
  assert.equal(new Set(cases.map(({ insertion, remove }) => `${insertion}/${remove.join(",")}`)).size, cases.length);
  return { planSha256, directions: directions.size, possibleInsertions: byPoint.size, solverArgs, insertions,
    scheduledCases: cases.length, orderedCasesSha256: sha256(JSON.stringify(cases)), cases };
}

function candidate(graph, scope, { insertion, remove }) {
  const deleted = new Set(remove);
  const originals = Array.from({ length: graph.vertices }, (_, v) => v).filter(v => !deleted.has(v));
  const remap = new Map(originals.map((original, index) => [original, index]));
  const edges = graph.edges.filter(([u, v]) => !deleted.has(u) && !deleted.has(v))
    .map(([u, v]) => [remap.get(u), remap.get(v)]);
  const newVertex = originals.length;
  for (const v of scope.insertions[insertion].neighbors) {
    if (!deleted.has(v)) edges.push([remap.get(v), newVertex]);
  }
  edges.sort(([a, b], [u, v]) => a - u || b - v);
  assert.equal(newVertex + 1, 447);
  return { vertices: newVertex + 1, edges, colors, originals };
}

function retainOldColors(graph, witness, originalCount) {
  const values = new Int8Array(originalCount).fill(-1);
  for (const [i, original] of graph.originals.entries()) values[original] = witness[i];
  return values;
}

function reuse(graph, bank) {
  for (const [source, saved] of bank) {
    const witness = graph.originals.map(v => saved[v]);
    if (witness.includes(-1)) continue;
    const forbidden = new Set();
    const inserted = graph.vertices - 1;
    for (const [u, v] of graph.edges) if (v === inserted) forbidden.add(witness[u]);
    const available = [0, 1, 2, 3].find(color => !forbidden.has(color));
    if (available === undefined) continue;
    witness.push(available);
    assert.ok(checkColoring(graph, witness));
    return { source, witness };
  }
  return null;
}

function solverWitness(graph, stdout) {
  const witness = Array.from({ length: graph.vertices }, () => -1);
  for (const line of stdout.split("\n").filter(line => line.startsWith("v "))) {
    for (const token of line.slice(2).trim().split(/\s+/u)) {
      const literal = Number(token);
      assert.ok(Number.isSafeInteger(literal) && Math.abs(literal) <= graph.vertices * colors);
      if (literal <= 0) continue;
      const zeroBased = literal - 1;
      const vertex = Math.floor(zeroBased / colors);
      if (witness[vertex] === -1) witness[vertex] = zeroBased % colors;
    }
  }
  assert.ok(checkColoring(graph, witness));
  return witness;
}

function run(graph, scope, output) {
  const bank = new Map();
  const records = join(output, "attempts.jsonl");
  const query = join(output, "current.cnf");
  writeFileSync(records, "", { flag: "wx" });
  let solverMilliseconds = 0;
  for (const [index, edit] of scope.cases.entries()) {
    const instance = candidate(graph, scope, edit);
    const reused = reuse(instance, bank);
    if (reused) {
      appendFileSync(records, JSON.stringify({ index, status: "reused-coloring", source: reused.source,
        witness: reused.witness.join("") }) + "\n");
      continue;
    }
    const remaining = plan.budget.maxTotalSolverSeconds * 1000 - solverMilliseconds;
    if (remaining < 100) continue;
    const limitMilliseconds = Math.min(plan.budget.perCaseSeconds * 1000, Math.floor(remaining));
    writeFileSync(query, coloringDimacs(instance));
    const began = performance.now();
    const result = spawnSync("timeout", ["--kill-after=1s", `${limitMilliseconds / 1000}s`,
      "cadical", ...scope.solverArgs, query], { encoding: "utf8" });
    const milliseconds = Math.ceil(performance.now() - began);
    solverMilliseconds += milliseconds;
    if (result.error) throw result.error;
    const details = { index, solverExit: result.status, signal: result.signal, limitMilliseconds, milliseconds };
    let record;
    if (result.status === 10 && /^s SATISFIABLE$/mu.test(result.stdout)) {
      const witness = solverWitness(instance, result.stdout);
      bank.set(index, retainOldColors(instance, witness, graph.vertices));
      record = { ...details, status: "solver-coloring", witness: witness.join("") };
    } else {
      const status = result.status === 124 ? "timeout" : result.status === 20 &&
        /^s UNSATISFIABLE$/mu.test(result.stdout) ? "unconfirmed-unsat" : "solver-error";
      record = { ...details, status };
      writeFileSync(join(output, `solver-${index}.log`), result.stdout + result.stderr);
    }
    appendFileSync(records, JSON.stringify(record) + "\n");
  }
}

const [mode, coordinatePath, scopePath, output] = process.argv.slice(2);
assert.ok(coordinatePath && scopePath);
const { coordinates, graph } = checkG449(readFileSync(coordinatePath, "utf8"));
const scope = freezeScope(coordinates, graph);
const { cases, ...descriptor } = scope;
if (mode === "--freeze") {
  writeFileSync(scopePath, JSON.stringify(descriptor, null, 2) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ insertedPoints: scope.insertions.length, candidates: cases.length,
    directions: scope.directions, possibleInsertions: scope.possibleInsertions, orderedCasesSha256: scope.orderedCasesSha256 }));
} else if (mode === "--run" && output) {
  assert.deepEqual(JSON.parse(readFileSync(scopePath, "utf8")), descriptor);
  run(graph, scope, output);
} else {
  throw new Error("Expected --freeze or --run with pinned coordinates, a scope path, and a run output directory");
}
