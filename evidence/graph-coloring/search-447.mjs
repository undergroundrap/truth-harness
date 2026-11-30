import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { pointKey, subtractPoints, unitNeighbors } from "../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, coloringDimacs, completeColorNeighborhood, completePartialColoring,
  normalizedColoringDimacs, triangleColoringDimacs } from "../../tools/graph-coloring-proof.mjs";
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

export function freezeScope(coordinates, graph) {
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

export function candidate(graph, scope, { insertion, remove }) {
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

export function solverWitness(graph, stdout) {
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

function formulaFor(graph, encoding) {
  if (encoding === "triangles") return triangleColoringDimacs(graph);
  if (encoding === "normalized") return normalizedColoringDimacs(graph);
  return { dimacs: coloringDimacs(graph) };
}

function run(graph, scope, output, encoding = "base") {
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
    const formula = formulaFor(instance, encoding);
    writeFileSync(query, formula.dimacs);
    const began = performance.now();
    const result = spawnSync("timeout", ["--kill-after=1s", `${limitMilliseconds / 1000}s`,
      "cadical", ...scope.solverArgs, query], { encoding: "utf8" });
    const milliseconds = Math.ceil(performance.now() - began);
    solverMilliseconds += milliseconds;
    if (result.error) throw result.error;
    const details = { index, solverExit: result.status, signal: result.signal, limitMilliseconds, milliseconds };
    if (encoding !== "base") {
      details.anchor = formula.anchor;
      details.dimacsSha256 = sha256(formula.dimacs);
      if (formula.triangles) details.triangles = formula.triangles.length;
    }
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

const readAttempts = raw => raw.trim() ? raw.trim().split("\n").map(line => JSON.parse(line)) : [];

function replay(graph, scope, attempts, encoding = "base", output) {
  const bank = new Map();
  const witnesses = [];
  const counts = { "solver-coloring": 0, "reused-coloring": 0, timeout: 0, "unconfirmed-unsat": 0, "solver-error": 0 };
  const records = readAttempts(attempts);
  let previous = -1;
  let solverMilliseconds = 0;
  for (const record of records) {
    assert.ok(Number.isSafeInteger(record.index) && record.index > previous && record.index < scope.cases.length);
    previous = record.index;
    assert.ok(Object.hasOwn(counts, record.status));
    counts[record.status]++;
    if (record.status !== "reused-coloring") {
      const remaining = plan.budget.maxTotalSolverSeconds * 1000 - solverMilliseconds;
      assert.equal(record.limitMilliseconds, Math.min(plan.budget.perCaseSeconds * 1000, Math.floor(remaining)));
      assert.ok(record.limitMilliseconds >= 100 && Number.isSafeInteger(record.milliseconds) && record.milliseconds > 0);
      solverMilliseconds += record.milliseconds;
      if (encoding !== "base") {
        const formula = formulaFor(candidate(graph, scope, scope.cases[record.index]), encoding);
        assert.deepEqual(record.anchor, formula.anchor);
        assert.equal(record.dimacsSha256, sha256(formula.dimacs));
        if (formula.triangles) assert.equal(record.triangles, formula.triangles.length);
      }
    }
    if (record.status === "timeout") assert.equal(record.solverExit, 124);
    if (record.status === "unconfirmed-unsat") assert.equal(record.solverExit, 20);
    if (record.status !== "solver-coloring" && record.status !== "reused-coloring") continue;
    const instance = candidate(graph, scope, scope.cases[record.index]);
    assert.match(record.witness, /^[0-3]+$/u);
    const witness = Array.from(record.witness, Number);
    assert.ok(checkColoring(instance, witness), "Recorded witness fails the exact candidate graph");
    if (output) witnesses.push({ index: record.index, witness: record.witness });
    if (record.status === "solver-coloring") {
      assert.equal(record.solverExit, 10);
      bank.set(record.index, retainOldColors(instance, witness, graph.vertices));
    } else {
      const saved = bank.get(record.source);
      assert.ok(saved, "Reused witness must name an earlier exact solver coloring");
      assert.deepEqual(reuse(instance, new Map([[record.source, saved]])), { source: record.source, witness });
    }
  }
  if (output) writeFileSync(output, JSON.stringify(witnesses, null, 2) + "\n", { flag: "wx" });
  const rejectedByColoring = counts["solver-coloring"] + counts["reused-coloring"];
  return {
    status: rejectedByColoring === scope.cases.length ? "neighborhood-exhausted" : "unresolved",
    scope: plan.key, orderedCasesSha256: scope.orderedCasesSha256, attemptsSha256: sha256(attempts),
    candidates: scope.cases.length, rejectedByColoring, unresolved: scope.cases.length - rejectedByColoring,
    unattempted: scope.cases.length - records.length, counts, solverMilliseconds
  };
}

function repairWithRecordedColorings(graph, scope, baseline, normalizedLog, radius = 0) {
  const known = new Set();
  const bank = new Map();
  const seen = new Set();
  function retain(key, instance, witness) {
    const original = retainOldColors(instance, witness, graph.vertices);
    const code = original.join(",");
    if (seen.has(code)) return;
    seen.add(code);
    bank.set(key, original);
  }
  const inputs = [{ name: "baseline", raw: baseline, encoding: "base" }];
  if (normalizedLog !== undefined) inputs.push({ name: "normalized", raw: normalizedLog, encoding: "normalized" });
  for (const input of inputs) {
    const solverScope = input.encoding !== "base" ? { ...scope, cases: scope.cases.slice(0, 24) } : scope;
    replay(graph, solverScope, input.raw, input.encoding);
    for (const { index, status, witness } of readAttempts(input.raw)) {
      if (status !== "solver-coloring" && status !== "reused-coloring") continue;
      known.add(index);
      retain(`${input.name}/${index}`, candidate(graph, scope, scope.cases[index]), Array.from(witness, Number));
    }
  }
  const checkedBefore = known.size;
  const seedWitnesses = bank.size;
  const repairs = [];
  const maximumChecks = 50_000;
  const nodeLimit = 256;
  let checks = 0;
  for (let pass = 0; pass < 3; pass++) {
    const before = known.size;
    for (const [index, edit] of scope.cases.entries()) {
      if (known.has(index)) continue;
      const instance = candidate(graph, scope, edit);
      for (const [source, original] of bank) {
        if (checks >= maximumChecks) break;
        checks++;
        const partial = [...instance.originals.map(v => original[v]), -1];
        const colorSearch = radius ? completeColorNeighborhood(instance, partial, nodeLimit, radius) : null;
        const witness = radius ? colorSearch?.witness : completePartialColoring(instance, partial);
        if (!witness) continue;
        assert.ok(checkColoring(instance, witness));
        const result = { index, source, restoredVertices: partial.filter(color => color === -1).length - 1,
          witness: witness.join("") };
        if (colorSearch) {
          result.neighborhoodVertices = colorSearch.neighborhoodVertices;
          result.nodes = colorSearch.nodes;
          result.changedRetainedColors = partial.filter((color, v) => color !== -1 && witness[v] !== color).length;
        }
        repairs.push(result);
        known.add(index);
        retain(`repair/${index}`, instance, witness);
        break;
      }
      if (checks >= maximumChecks) break;
    }
    if (known.size === before || checks >= maximumChecks) break;
  }
  return {
    status: known.size === scope.cases.length ? "neighborhood-exhausted" : "unresolved",
    orderedCasesSha256: scope.orderedCasesSha256,
    inputs: inputs.map(({ name, raw }) => ({ name, sha256: sha256(raw) })),
    method: radius === 2 ? "two-hop-neighborhood" : radius === 1 ? "one-hop-neighborhood" : "changed-vertices",
    maxChecks: maximumChecks, nodeLimit: radius ? nodeLimit : null,
    candidates: scope.cases.length, seedWitnesses, checkedBefore, checks,
    additionalColorings: repairs.length, unresolved: scope.cases.length - known.size, repairs
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, coordinatePath, scopePath, output, extra] = process.argv.slice(2);
  assert.ok(coordinatePath && scopePath);
  const { coordinates, graph } = checkG449(readFileSync(coordinatePath, "utf8"));
  const scope = freezeScope(coordinates, graph);
  const { cases, ...descriptor } = scope;
  const encoding = mode?.endsWith("-triangles") ? "triangles" : mode?.endsWith("-normalized") ? "normalized" : "base";
  const matched = encoding !== "base" || mode === "--replay-baseline-prefix";
  if (matched) {
    const planName = encoding === "triangles" ? "./triangle-search-plan.json" : "./normalization-plan.json";
    const study = JSON.parse(readFileSync(new URL(planName, import.meta.url), "utf8"));
    assert.equal(study.scope, plan.key);
    assert.equal(study.perCaseSeconds, plan.budget.perCaseSeconds);
    assert.equal(study.orderedCasesSha256, scope.orderedCasesSha256);
    assert.equal(study.cases, 24);
    scope.cases = scope.cases.slice(0, study.cases);
  }
  if (mode === "--freeze") {
    writeFileSync(scopePath, JSON.stringify(descriptor, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ insertedPoints: scope.insertions.length, candidates: cases.length,
      directions: scope.directions, possibleInsertions: scope.possibleInsertions, orderedCasesSha256: scope.orderedCasesSha256 }));
  } else {
    assert.ok(output, "Expected an output directory or saved log for the selected replay mode");
    assert.deepEqual(JSON.parse(readFileSync(scopePath, "utf8")), descriptor);
    if (mode === "--run" || mode === "--run-normalized" || mode === "--run-triangles") run(graph, scope, output, encoding);
    else if (mode === "--replay" || mode === "--replay-normalized" || mode === "--replay-baseline-prefix" ||
        mode === "--replay-triangles") {
      console.log(JSON.stringify(replay(graph, scope, readFileSync(output, "utf8"), encoding, extra), null, 2));
    } else if (mode === "--repair" || mode === "--repair-neighbors" || mode === "--repair-two-hops") {
      const extraLog = extra ? readFileSync(extra, "utf8") : undefined;
      const repaired = repairWithRecordedColorings(graph, scope, readFileSync(output, "utf8"), extraLog,
        mode === "--repair-two-hops" ? 2 : mode === "--repair-neighbors" ? 1 : 0);
      console.log(JSON.stringify(repaired, null, 2));
    } else throw new Error("Unknown 447-vertex search or replay mode");
  }
}
