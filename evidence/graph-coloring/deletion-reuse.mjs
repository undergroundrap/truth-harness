import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring, completeColorNeighborhood, completePartialColoring, triangleColoringDimacs }
  from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { checkedG449Rotations } from "./rotation-447.mjs";
import { candidate, freezeScope, solverWitness } from "./search-447.mjs";

const colors = 4;
const read = path => readFileSync(path, "utf8");

function oneDeletion(graph, removed) {
  const originals = Array.from({ length: graph.vertices }, (_, i) => i).filter(v => v !== removed);
  const remap = new Map(originals.map((v, i) => [v, i]));
  const edges = graph.edges.filter(([u, v]) => u !== removed && v !== removed)
    .map(([u, v]) => [remap.get(u), remap.get(v)]);
  return { vertices: originals.length, edges, colors, originals };
}

function projectBack(instance, witness, originalCount) {
  const original = new Array(originalCount).fill(-1);
  for (const [i, v] of instance.originals.entries()) original[v] = witness[i];
  return original;
}

function liveWeights(scope, vertices) {
  const counts = new Array(vertices).fill(0);
  for (const edit of scope.cases) for (const removed of edit.remove) counts[removed]++;
  return counts.map((candidates, removed) => ({ removed, candidates }))
    .filter(item => item.candidates > 0)
    .sort((a, b) => b.candidates - a.candidates || a.removed - b.removed)
    .slice(0, 8);
}

function spread(graph, scope, donors, known) {
  const witnesses = [];
  const originalColors = donors.map(donor => ({ removed: donor.removed,
    turns: donor.turns, values: projectBack(oneDeletion(graph, donor.removed), donor.witness, graph.vertices) }));
  for (const [index, edit] of scope.cases.entries()) {
    if (known.has(index)) continue;
    const instance = candidate(graph, scope, edit);
    for (const donor of originalColors) {
      if (!edit.remove.includes(donor.removed)) continue;
      const witness = completePartialColoring(instance, [...instance.originals.map(v => donor.values[v]), -1]);
      if (!witness) continue;
      assert.ok(checkColoring(instance, witness));
      known.add(index);
      witnesses.push({ index, removedInDonor: donor.removed, turns: donor.turns, witness: witness.join("") });
      break;
    }
  }
  return witnesses;
}

function transfer(graph, scope, paths) {
  const known = new Set();
  const bank = [];
  const inputs = paths.map((path, log) => {
    const raw = read(path);
    for (const record of raw.trim().split("\n").map(row => JSON.parse(row))) {
      if (record.status !== "solver-coloring") continue;
      const instance = candidate(graph, scope, scope.cases[record.index]);
      const witness = Array.from(record.witness, Number);
      assert.ok(checkColoring(instance, witness));
      known.add(record.index);
      bank.push({ log, index: record.index, color: projectBack(instance, witness, graph.vertices) });
    }
    return sha256(raw);
  });
  const priorities = liveWeights(scope, graph.vertices);
  const donors = [];
  for (const { removed } of priorities) {
    const smaller = oneDeletion(graph, removed);
    for (const seed of bank) {
      const partial = smaller.originals.map(v => seed.color[v]);
      const direct = completePartialColoring(smaller, partial);
      const witness = direct ?? completeColorNeighborhood(smaller, partial, 256)?.witness;
      if (!witness) continue;
      assert.ok(checkColoring(smaller, witness));
      donors.push({ removed, sourceLog: seed.log, sourceIndex: seed.index, witness });
      break;
    }
  }
  const baseline = known.size;
  const witnesses = spread(graph, scope, donors, known);
  return {
    status: known.size === scope.cases.length ? "neighborhood-exhausted" : "unresolved",
    orderedCasesSha256: scope.orderedCasesSha256, inputs, baseline, priorities,
    donors: donors.map(donor => ({ ...donor, witness: donor.witness.join("") })),
    additionalColorings: witnesses.length, unresolved: scope.cases.length - known.size, witnesses
  };
}

function repairDonors(graph, scope, paths) {
  const bank = new Map();
  const inputs = paths.map(path => {
    const raw = read(path);
    const doc = JSON.parse(raw);
    if (!Array.isArray(doc)) assert.equal(doc.orderedCasesSha256, scope.orderedCasesSha256);
    const records = Array.isArray(doc) ? doc : doc.repairs ?? doc.transferred;
    assert.ok(Array.isArray(records));
    for (const { index, witness } of records) {
      assert.ok(Number.isSafeInteger(index) && index >= 0 && index < scope.cases.length);
      assert.match(witness, /^[0-3]+$/u);
      const instance = candidate(graph, scope, scope.cases[index]);
      const values = Array.from(witness, Number);
      assert.ok(checkColoring(instance, values));
      if (!bank.has(index)) bank.set(index, projectBack(instance, values, graph.vertices));
    }
    return { sha256: sha256(raw), records: records.length };
  });
  const radius = 3;
  const nodeLimit = 2048;
  const donors = [];
  const trials = [];
  for (const { removed, candidates } of liveWeights(scope, graph.vertices)) {
    const smaller = oneDeletion(graph, removed);
    let checks = 0;
    for (const [sourceIndex, colors] of bank) {
      checks++;
      const partial = smaller.originals.map(vertex => colors[vertex]);
      const found = completeColorNeighborhood(smaller, partial, nodeLimit, radius);
      if (!found) continue;
      assert.ok(checkColoring(smaller, found.witness));
      donors.push({ removed, sourceIndex, ...found });
      break;
    }
    trials.push({ removed, candidates, checks });
  }
  const known = new Set(bank.keys());
  const witnesses = spread(graph, scope, donors, known);
  return { orderedCasesSha256: scope.orderedCasesSha256, inputs, radius, nodeLimit,
    knownBefore: bank.size, trials, donors: donors.map(donor => ({ ...donor, witness: donor.witness.join("") })),
    additionalColorings: witnesses.length, unresolved: scope.cases.length - known.size, witnesses };
}

function rotateDonors(coordinates, graph, scope, donorPath, censusPath) {
  const donorRaw = read(donorPath);
  const censusRaw = read(censusPath);
  const saved = JSON.parse(donorRaw);
  const census = JSON.parse(censusRaw);
  assert.equal(saved.orderedCasesSha256, scope.orderedCasesSha256);
  assert.equal(census.orderedCasesSha256, scope.orderedCasesSha256);
  const known = new Set([...census.directlyChecked, ...census.transferred.map(({ index }) => index)]);
  for (const { index, witness } of saved.witnesses) {
    assert.ok(checkColoring(candidate(graph, scope, scope.cases[index]), Array.from(witness, Number)));
    known.add(index);
  }
  const knownBefore = known.size;
  const rotations = checkedG449Rotations(coordinates, graph);
  const donors = [];
  for (const savedDonor of saved.donors) {
    const old = oneDeletion(graph, savedDonor.removed);
    const witness = Array.from(savedDonor.witness, Number);
    assert.ok(checkColoring(old, witness));
    for (const [turns, labels] of rotations.entries()) {
      const removed = labels[savedDonor.removed];
      const rotated = oneDeletion(graph, removed);
      const mapped = new Map(old.originals.map((vertex, i) => [labels[vertex], witness[i]]));
      const rotatedWitness = rotated.originals.map(vertex => mapped.get(vertex));
      assert.ok(checkColoring(rotated, rotatedWitness));
      donors.push({ removed, turns, witness: rotatedWitness });
    }
  }
  const witnesses = spread(graph, scope, donors, known);
  return { orderedCasesSha256: scope.orderedCasesSha256, donorSha256: sha256(donorRaw), censusSha256: sha256(censusRaw),
    knownBefore, donors: donors.map(donor => ({ ...donor, witness: donor.witness.join("") })),
    additionalColorings: witnesses.length, unresolved: scope.cases.length - known.size, witnesses };
}

function donorPlan(scope) {
  const plan = JSON.parse(read(new URL("./donor-search-plan.json", import.meta.url)));
  assert.equal(plan.orderedCasesSha256, scope.orderedCasesSha256);
  assert.equal(plan.donors, 4);
  assert.equal(plan.secondsPerDonor, 300);
  return plan;
}

function solveDonors(graph, scope, directory) {
  const plan = donorPlan(scope);
  const log = join(directory, "attempts.jsonl");
  writeFileSync(log, "", { flag: "wx" });
  const priorities = liveWeights(scope, graph.vertices).slice(0, plan.donors);
  for (const { removed } of priorities) {
    const smaller = oneDeletion(graph, removed);
    const formula = triangleColoringDimacs(smaller);
    const file = join(directory, "donor.cnf");
    writeFileSync(file, formula.dimacs);
    const started = performance.now();
    const run = spawnSync("timeout", ["--kill-after=5s", `${plan.secondsPerDonor}s`, "cadical",
      ...scope.solverArgs, file], { encoding: "utf8" });
    if (run.error) throw run.error;
    const milliseconds = Math.ceil(performance.now() - started);
    writeFileSync(join(directory, `donor-${removed}.log`), run.stdout + run.stderr);
    const record = { removed, milliseconds, solverExit: run.status, anchor: formula.anchor,
      triangles: formula.triangles.length, dimacsSha256: sha256(formula.dimacs) };
    if (run.status === 10 && /^s SATISFIABLE$/mu.test(run.stdout)) {
      record.witness = solverWitness(smaller, run.stdout).join("");
    }
    appendFileSync(log, JSON.stringify(record) + "\n");
  }
}

function replayDonors(graph, scope, path) {
  const plan = donorPlan(scope);
  const priorities = liveWeights(scope, graph.vertices).slice(0, plan.donors);
  const raw = read(path);
  const records = raw.trim() ? raw.trim().split("\n").map(row => JSON.parse(row)) : [];
  const donors = [];
  for (const [index, record] of records.entries()) {
    const { removed } = priorities[index];
    assert.equal(record.removed, removed);
    const graphWithDeletion = oneDeletion(graph, removed);
    const formula = triangleColoringDimacs(graphWithDeletion);
    assert.equal(record.dimacsSha256, sha256(formula.dimacs));
    assert.equal(record.triangles, formula.triangles.length);
    assert.deepEqual(record.anchor, formula.anchor);
    if (record.solverExit !== 10) continue;
    assert.match(record.witness, /^[0-3]{448}$/u);
    const witness = Array.from(record.witness, Number);
    assert.ok(checkColoring(graphWithDeletion, witness));
    donors.push({ removed, witness });
  }
  const witnesses = spread(graph, scope, donors, new Set());
  return { orderedCasesSha256: scope.orderedCasesSha256, attemptsSha256: sha256(raw), priorities,
    solvedDonors: donors.map(donor => donor.removed), attempted: records.length,
    verifiedCandidates: witnesses.length, witnesses };
}

const [mode, coordinatesPath, scopePath, ...logs] = process.argv.slice(2);
assert.ok(mode && coordinatesPath && scopePath && logs.length);
const { coordinates, graph } = checkG449(read(coordinatesPath));
const scope = freezeScope(coordinates, graph);
const { cases: _cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopePath)), descriptor);
if (mode === "--reuse") console.log(JSON.stringify(transfer(graph, scope, logs), null, 2));
else if (mode === "--repair-donors") console.log(JSON.stringify(repairDonors(graph, scope, logs), null, 2));
else if (mode === "--rotate-donors") console.log(JSON.stringify(rotateDonors(coordinates, graph, scope, ...logs), null, 2));
else if (mode === "--solve") solveDonors(graph, scope, logs[0]);
else if (mode === "--replay") console.log(JSON.stringify(replayDonors(graph, scope, logs[0]), null, 2));
else throw new Error("Expected --reuse, --repair-donors, --rotate-donors, --solve or --replay for the deletion witnesses");
