import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pointKey } from "../../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, coloringDimacs, completeColorNeighborhood, completePartialColoring,
  normalizedColoringDimacs } from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { candidate, freezeScope } from "../search-447.mjs";
import { checkedInputs, pairedGraph, plan, planRaw } from "./paired-edits.mjs";

const read = path => readFileSync(path, "utf8");
const local = path => new URL(path, import.meta.url);
const scope = JSON.parse(read(local("paired-edit-scope.json")));
const limits = plan.comparison;
const arms = ["baseline", "reuse"];

assert.equal(sha256(planRaw), scope.planSha256);
assert.equal(sha256(JSON.stringify(scope.cases)), scope.orderedCasesSha256);

function donorBank({ coordinates, graph }) {
  const previous = freezeScope(coordinates, graph);
  const source = JSON.parse(read(local("../witness-reuse/complete/witnesses.json")));
  const rotations = JSON.parse(read(local("../witness-reuse/donor-rotations.json")));
  assert.equal(source.orderedCasesSha256, previous.orderedCasesSha256);
  assert.equal(rotations.orderedCasesSha256, previous.orderedCasesSha256);
  assert.equal(source.witnesses.length, previous.cases.length);
  assert.equal(rotations.donors.length, 7);
  const points = coordinates.points.map(pointKey);
  function checkedDonor(id, instance, keys, witness) {
    const colors = Array.from(witness, Number);
    assert.ok(checkColoring(instance, colors), id);
    return { id, colors: new Map(keys.map((key, i) => [key, colors[i]])) };
  }

  const edits = source.witnesses.map(({ index, witness }, slot) => {
    assert.equal(index, slot);
    const edit = previous.cases[index];
    const instance = candidate(graph, previous, edit);
    const keys = instance.originals.map(vertex => points[vertex]);
    keys.push(pointKey(previous.insertions[edit.insertion].point));
    return checkedDonor("edit/" + index, instance, keys, witness);
  });
  const rotated = rotations.donors.map(({ turns, removed, witness }) => {
    const keys = points.filter((_, v) => v !== removed);
    const edges = graph.edges.filter(edge => !edge.includes(removed))
      .map(edge => edge.map(v => v > removed ? v - 1 : v));
    return checkedDonor("rotation/" + turns, { vertices: keys.length, edges, colors: 4 }, keys, witness);
  });
  return [...edits, ...rotated];
}

function alignToAnchor(partial, anchor) {
  const palette = [0, 1, 2, 3];
  const colorMap = new Map();
  for (const [i, vertex] of anchor.entries()) {
    if (partial[vertex] === -1) continue;
    assert.ok(!colorMap.has(partial[vertex]));
    colorMap.set(partial[vertex], i);
  }
  const spare = palette.filter(color => !Array.from(colorMap.values()).includes(color));
  for (const color of palette) if (!colorMap.has(color)) colorMap.set(color, spare.shift());
  return partial.map(color => color === -1 ? -1 : colorMap.get(color));
}

function reuseColoring(graph, bank, deadline) {
  const keys = graph.points.map(pointKey);
  const best = bank.map(({ id, colors }) => {
    let missing = 0;
    const partial = keys.map(key => {
      const color = colors.get(key);
      if (color !== undefined) return color;
      missing++;
      return -1;
    });
    return { id, partial, missing };
  }).sort((a, b) => a.missing - b.missing).slice(0, limits.donorsPerCandidate);
  for (const { id, partial, missing } of best) {
    if (performance.now() >= deadline) break;
    if (missing > 4) continue;
    const witness = completePartialColoring(graph, partial);
    if (witness) return { witness, donor: id, method: "completion", projectedVertices: graph.vertices - missing };
  }
  for (const radius of limits.radii) {
    for (const { id, partial, missing } of best) {
      if (performance.now() >= deadline) break;
      const repaired = completeColorNeighborhood(graph, partial, limits.nodesPerRepair, radius);
      if (repaired) return { ...repaired, donor: id, method: "repair", radius,
        projectedVertices: graph.vertices - missing };
    }
  }
  const [{ id, partial, missing }] = best;
  return { partial, donor: id, projectedVertices: graph.vertices - missing };
}

function phaseFile(partial, anchor) {
  return alignToAnchor(partial, anchor).flatMap((color, vertex) => color === -1 ? []
    : [0, 1, 2, 3].map(c => (vertex * 4 + c + 1) * (c === color ? 1 : -1))).join("\n") + "\n";
}

function cgroupCpuMicroseconds() {
  const usage = /^usage_usec (\d+)$/mu.exec(read("/sys/fs/cgroup/cpu.stat"));
  assert.ok(usage, "Expected Docker's cgroup v2 CPU accounting");
  return Number(usage[1]);
}

function checkedWitness(graph, witness) {
  assert.ok(checkColoring(graph, Array.from(witness, Number)), "Invalid four-color witness");
  return Array.from(witness).join("");
}

function runArm({ graph, anchor, arm, query, schedule, phases, solver, bank, log }) {
  const cpu = cgroupCpuMicroseconds();
  const began = performance.now();
  const stop = began + limits.budgetMillisecondsPerArmPerCandidate;
  function finish(details) {
    return { arm, ...details, milliseconds: Math.ceil(performance.now() - began),
      cpuMicroseconds: cgroupCpuMicroseconds() - cpu };
  }

  const args = [query, schedule];
  let donorDetails = {};
  if (arm === "reuse") {
    const { partial, witness, ...reuse } = reuseColoring(graph, bank, began + limits.repairBudgetMilliseconds);
    donorDetails = { ...reuse, donorMilliseconds: Math.ceil(performance.now() - began) };
    if (witness) return finish({ ...donorDetails, status: "four-coloring-checked",
      witness: checkedWitness(graph, witness) });
    writeFileSync(phases, phaseFile(partial, anchor));
    args.push(phases);
  }
  const remaining = Math.floor(stop - performance.now());
  if (remaining < 1) return finish({ ...donorDetails, status: "timeout", stage: "before-solver" });
  const result = spawnSync(solver, args, { timeout: remaining, killSignal: "SIGKILL", encoding: "utf8" });
  const details = { ...donorDetails, method: "solver", solverBudgetMilliseconds: remaining,
    processExit: result.status, signal: result.signal };
  if (result.error || result.status !== 0) {
    const status = result.error?.code === "ETIMEDOUT" ? "timeout" : "solver-error";
    writeFileSync(log, JSON.stringify({ ...result, output: undefined }) + "\n");
    return finish({ ...details, status, error: result.error?.code ?? null });
  }
  const answer = JSON.parse(result.stdout);
  assert.equal(answer.index, 0);
  const solved = { ...details, solverStatus: answer.solverStatus, solverMilliseconds: answer.milliseconds };
  if (answer.solverStatus === 10) return finish({ ...solved, status: "four-coloring-checked",
    witness: checkedWitness(graph, answer.witness) });
  assert.ok(answer.solverStatus === 0 || answer.solverStatus === 20);
  return finish({ ...solved, status: answer.solverStatus === 20 ? "unconfirmed-unsat" : "timeout" });
}

function scopeCase(seeds, edit) {
  const seed = seeds.find(({ label }) => label === edit.seed);
  const frozenSeed = scope.seeds.find(({ label }) => label === edit.seed);
  assert.equal(seed.sha256, frozenSeed.inputSha256);
  const graph = pairedGraph(seed, frozenSeed.pairs[edit.pair], edit.remove);
  assert.equal(graph.edges.length, edit.edges);
  assert.equal(sha256(coloringDimacs(graph)), edit.formulaSha256);
  const normalized = normalizedColoringDimacs(graph);
  assert.equal(sha256(normalized.dimacs), edit.comparisonFormulaSha256);
  return { graph, ...normalized };
}

function compare(seeds, bank, solver, output, shard) {
  assert.ok(Number.isInteger(shard) && shard >= 0 && shard < limits.shards);
  const attempts = join(output, "attempts.jsonl");
  const schedule = join(output, "schedule.txt");
  const query = join(output, "current.cnf");
  const phases = join(output, "current-phases.txt");
  writeFileSync(attempts, "", { flag: "wx" });
  const solverSha256 = sha256(readFileSync(solver));
  for (const edit of scope.cases.filter(({ index }) => index % limits.shards === shard)) {
    const { graph, dimacs, anchor } = scopeCase(seeds, edit);
    writeFileSync(query, dimacs);
    writeFileSync(schedule, "p cases 1 0 " + graph.vertices * 4 + "\n0\n");
    const order = edit.index % 2 === 0 ? arms : [...arms].reverse();
    for (const arm of order) {
      const log = join(output, "solver-" + edit.index + "-" + arm + ".json");
      const record = runArm({ graph, anchor, arm, query, schedule, phases, solver, bank, log });
      appendFileSync(attempts, JSON.stringify({ index: edit.index, seed: edit.seed,
        comparisonFormulaSha256: edit.comparisonFormulaSha256, solverSha256, ...record }) + "\n");
    }
  }
}

function smoke(solver, output) {
  const graph = { vertices: 4, edges: [[0, 1], [0, 2], [1, 2], [2, 3]], colors: 4,
    points: [[0n], [1n], [2n], [3n]] };
  const { dimacs, anchor } = normalizedColoringDimacs(graph);
  const query = join(output, "smoke.cnf");
  const schedule = join(output, "smoke-schedule.txt");
  const phases = join(output, "smoke-phases.txt");
  const log = join(output, "smoke-error.json");
  writeFileSync(query, dimacs);
  writeFileSync(schedule, "p cases 1 0 16\n0\n");
  const donor = { id: "smoke", colors: new Map([["0", 3], ["1", 0], ["2", 2]]) };
  assert.equal(phaseFile([3, 0, 2, -1], anchor), "1\n-2\n-3\n-4\n-5\n6\n-7\n-8\n-9\n-10\n11\n-12\n");
  const baseline = runArm({ graph, anchor, arm: "baseline", query, schedule, phases, solver, log });
  const reuse = runArm({ graph, anchor, arm: "reuse", query, schedule, phases, solver, bank: [donor], log });
  assert.equal(baseline.status, "four-coloring-checked");
  assert.equal(reuse.status, "four-coloring-checked");
  assert.equal(reuse.method, "completion");
  assert.throws(() => checkedWitness(graph, "0012"), /Invalid four-color witness/u);
  console.log(JSON.stringify({ baseline, reuse, badWitness: "rejected" }));
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "--smoke") {
  assert.equal(args.length, 2);
  smoke(...args);
} else {
  assert.ok(mode === "--compare" && args.length === 5,
    "Expected --compare PINNED_GRAPHS PINNED_G449 SOLVER OUTPUT SHARD or --smoke SOLVER OUTPUT");
  const [directory, coords449, solver, output, shard] = args;
  const { seeds, prior } = checkedInputs(directory, coords449);
  compare(seeds, donorBank(prior), solver, output, Number(shard));
}
