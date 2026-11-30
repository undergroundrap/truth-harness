import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { checkColoring, normalizedColoringDimacs } from "../../tools/graph-coloring-proof.mjs";
import { parseDimacs, sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const colors = 4;
const variable = (vertex, color) => colors * vertex + color + 1;
const vertexOf = literal => Math.floor((Math.abs(literal) - 1) / colors);
const colorOf = literal => (Math.abs(literal) - 1) % colors;

function incrementalFormula(graph, scope) {
  const oldVertices = graph.vertices;
  const witnessVertices = oldVertices + 1;
  const witnessVariables = witnessVertices * colors;
  const erase = vertex => witnessVariables + 1 + vertex;
  const insert = option => erase(oldVertices) + option;
  const deletable = new Set(scope.cases.flatMap(edit => edit.remove));
  const permanentEdges = graph.edges.filter(edge => edge.every(vertex => !deletable.has(vertex)));
  const normalized = normalizedColoringDimacs({ vertices: witnessVertices, colors, edges: permanentEdges });
  const plain = parseDimacs(normalized.dimacs).formula;
  const formula = plain.slice(0, witnessVertices);
  for (const [u, v] of graph.edges) {
    for (let c = 0; c < colors; c++) formula.push([erase(u), erase(v), -variable(u, c), -variable(v, c)]);
  }
  for (const [i, proposal] of scope.insertions.entries()) {
    for (const u of proposal.neighbors) {
      for (let c = 0; c < colors; c++) {
        formula.push([-insert(i), erase(u), -variable(u, c), -variable(oldVertices, c)]);
      }
    }
  }
  formula.push(...plain.slice(witnessVertices + permanentEdges.length * colors));
  const assignments = scope.cases.map(({ remove, insertion }) => {
    const erased = new Set(remove);
    const values = Array.from({ length: oldVertices }, (_, v) => erased.has(v) ? erase(v) : -erase(v));
    for (const [i] of scope.insertions.entries()) values.push(i === insertion ? insert(i) : -insert(i));
    return values;
  });
  return { formula, assignments, witnessVariables, anchor: normalized.anchor,
    variables: insert(scope.insertions.length - 1) };
}

function verifyProjection(spec, instance, assumptions) {
  const labels = [...instance.originals, spec.witnessVariables / colors - 1];
  const remap = new Map(labels.map((label, index) => [label, index]));
  const units = spec.anchor.map((v, c) => [variable(remap.get(v), c)]);
  const original = parseDimacs(normalizedColoringDimacs(instance).dimacs).formula;
  const expected = new Set(original.slice(0, -3).concat(units).map(row => row.join(",")));
  assert.equal(expected.size, original.length, "Expected each projected constraint once");
  const active = new Set(assumptions);
  for (const row of spec.formula) {
    if (row.some(literal => active.has(literal))) continue;
    const residual = row.filter(literal => Math.abs(literal) <= spec.witnessVariables);
    const vertices = residual.map(vertexOf);
    if (vertices.some(v => !remap.has(v))) {
      assert.ok(vertices.every(v => v === vertices[0] && !remap.has(v)),
        "Projected assumptions retain an edge at a deleted vertex");
      assert.ok(residual.some(literal => (colorOf(literal) === 0) === (literal > 0)),
        "Projected assumptions leave an unsatisfied isolated vertex clause");
    } else {
      const projected = residual.map(literal =>
        Math.sign(literal) * variable(remap.get(vertexOf(literal)), colorOf(literal)));
      assert.ok(expected.delete(projected.join(",")), "Projected assumptions change a graph clause");
    }
  }
  assert.equal(expected.size, 0, "Projected assumptions omit a graph clause");
}

function prepare(graph, scope, output, caseCount = scope.cases.length) {
  const spec = incrementalFormula(graph, scope);
  for (const [index, edit] of scope.cases.entries()) {
    verifyProjection(spec, candidate(graph, scope, edit), spec.assignments[index]);
  }
  const wrong = spec.assignments[0].slice();
  const erased = scope.cases[0].remove[0];
  wrong[erased] *= -1;
  assert.throws(() => verifyProjection(spec, candidate(graph, scope, scope.cases[0]), wrong),
    /Projected assumptions/u);
  const dimacs = `p cnf ${spec.variables} ${spec.formula.length}\n` +
    spec.formula.map(clause => clause.join(" ") + " 0\n").join("");
  const schedule = `p cases ${caseCount} ${spec.assignments[0].length} ${spec.witnessVariables}\n` +
    spec.assignments.slice(0, caseCount).map((lits, index) => index + " " + lits.join(" ") + "\n").join("");
  writeFileSync(join(output, "guarded.cnf"), dimacs, { flag: "wx" });
  writeFileSync(join(output, "schedule.txt"), schedule, { flag: "wx" });
  return { vertices: graph.vertices, variables: spec.variables, guardedClauses: spec.formula.length,
    replayedProjections: scope.cases.length, assumptionsPerCase: spec.assignments[0].length, anchor: spec.anchor,
    changedAssumptionRejected: true, orderedCasesSha256: scope.orderedCasesSha256,
    dimacsSha256: sha256(dimacs), scheduleSha256: sha256(schedule) };
}

function preparePhaseTrial(graph, scope, output, seedLog) {
  const plan = JSON.parse(readFileSync(new URL("./phase-search-plan.json", import.meta.url), "utf8"));
  assert.equal(plan.orderedCasesSha256, scope.orderedCasesSha256);
  assert.equal(sha256(seedLog), plan.seedLogSha256);
  const seed = seedLog.trim().split("\n").map(line => JSON.parse(line)).find(record => record.index === plan.seedCase);
  assert.equal(seed?.status, "solver-coloring");
  const instance = candidate(graph, scope, scope.cases[seed.index]);
  assert.match(seed.witness, /^[0-3]+$/u);
  const witness = Array.from(seed.witness, Number);
  const projection = prepare(graph, scope, output, plan.cases);
  const input = decisionPhases(instance, witness, projection.anchor);
  writeFileSync(join(output, "phases.txt"), input, { flag: "wx" });
  return { ...projection, scheduledCases: plan.cases, seedCase: seed.index,
    phaseCount: instance.originals.length * colors, phaseSha256: sha256(input) };
}

export function decisionPhases(instance, witness, anchor) {
  assert.ok(checkColoring(instance, witness));
  const anchorColors = anchor.map(vertex => witness[instance.originals.indexOf(vertex)]);
  assert.equal(new Set(anchorColors).size, 3);
  assert.ok(anchorColors.every(color => Number.isSafeInteger(color) && color >= 0 && color < colors));
  const colorOrder = [...anchorColors, [0, 1, 2, 3].find(color => !anchorColors.includes(color))];
  const phases = instance.originals.flatMap((vertex, index) =>
    colorOrder.map((color, c) => (color === witness[index] ? 1 : -1) * variable(vertex, c)));
  return phases.join(" ") + "\n";
}

export function replayGuardedSearch(graph, scope, raw, output) {
  const records = raw.trim() ? raw.trim().split("\n").map(line => JSON.parse(line)) : [];
  const counts = { "solver-coloring": 0, interrupted: 0, "unconfirmed-unsat": 0 };
  const witnesses = [];
  let solverMilliseconds = 0;
  for (const [index, record] of records.entries()) {
    assert.equal(record.index, index);
    assert.ok(index < scope.cases.length);
    assert.equal(record.limitMilliseconds, Math.min(30000, 3600000 - solverMilliseconds));
    assert.ok(record.limitMilliseconds > 0 && Number.isSafeInteger(record.milliseconds) && record.milliseconds >= 0);
    solverMilliseconds += record.milliseconds;
    if (record.solverStatus === 10) {
      const instance = candidate(graph, scope, scope.cases[index]);
      assert.match(record.witness, /^[0-3]{450}$/u);
      const witness = [...instance.originals, graph.vertices].map(vertex => Number(record.witness[vertex]));
      assert.ok(checkColoring(instance, witness));
      counts["solver-coloring"]++;
      witnesses.push({ index: scope.candidateIndices?.[index] ?? index, witness: witness.join("") });
    } else if (record.solverStatus === 0) counts.interrupted++;
    else {
      assert.equal(record.solverStatus, 20);
      counts["unconfirmed-unsat"]++;
    }
  }
  if (output) writeFileSync(output, JSON.stringify(witnesses, null, 2) + "\n", { flag: "wx" });
  return { status: witnesses.length === scope.cases.length ? "neighborhood-exhausted" : "unresolved",
    orderedCasesSha256: scope.orderedCasesSha256, attemptsSha256: sha256(raw), candidates: scope.cases.length,
    rejectedByColoring: witnesses.length, unresolved: scope.cases.length - witnesses.length,
    unattempted: scope.cases.length - records.length, counts, solverMilliseconds };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, coordinatePath, scopePath, data, witnessPath] = process.argv.slice(2);
  assert.ok(mode && coordinatePath && scopePath && data);
  const { coordinates, graph } = checkG449(readFileSync(coordinatePath, "utf8"));
  const scope = freezeScope(coordinates, graph);
  const { cases: _cases, ...descriptor } = scope;
  assert.deepEqual(JSON.parse(readFileSync(scopePath, "utf8")), descriptor);
  if (mode === "--prepare") console.log(JSON.stringify(prepare(graph, scope, data), null, 2));
  else if (mode === "--prepare-phase-trial") {
    console.log(JSON.stringify(preparePhaseTrial(graph, scope, data, readFileSync(witnessPath, "utf8")), null, 2));
  } else if (mode === "--replay") {
    console.log(JSON.stringify(replayGuardedSearch(graph, scope, readFileSync(data, "utf8"), witnessPath), null, 2));
  } else throw new Error("Expected --prepare, --prepare-phase-trial or --replay for the frozen incremental SAT search");
}
