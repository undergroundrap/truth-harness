import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pointKey } from "../../../tools/cyclotomic-unit-distance.mjs";
import { checkColoring, completeColorNeighborhood, completePartialColoring }
  from "../../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkedInputs, pairedGraph } from "./paired-edits.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const planRaw = read("donor-extension-plan.json");
const plan = JSON.parse(planRaw);
const scope = JSON.parse(read("paired-edit-scope.json"));
const replayRaw = read("paired-run/replay.json");
assert.equal(sha256(replayRaw), plan.pairedReplaySha256);
assert.equal(sha256(JSON.stringify(scope.cases)), plan.pairedCasesSha256);
const replay = JSON.parse(replayRaw);
assert.equal(replay.orderedCasesSha256, plan.pairedCasesSha256);
const [directory, source449] = process.argv.slice(2);
assert.ok(directory && source449, "Pass the pinned graphs directory and G449.k21");
const { seeds } = checkedInputs(directory, source449);
const groups = scope.cases.map(edit => `${edit.seed}/${edit.pair}`);
const graphs = scope.cases.map(edit => {
  const index = scope.seeds.findIndex(seed => seed.label === edit.seed);
  return pairedGraph(seeds[index], scope.seeds[index].pairs[edit.pair], edit.remove);
});

const bank = new Map();
for (const { shard, sha256: hash, records } of replay.attempts.files) {
  const raw = read(`paired-run/attempts/${shard}/attempts.jsonl`);
  assert.equal(sha256(raw), hash);
  const attempts = raw.trimEnd().split("\n").map(line => JSON.parse(line));
  assert.equal(attempts.length, records);
  for (const { index, arm, witness, status } of attempts) {
    if (status !== "four-coloring-checked") continue;
    const graph = graphs[index];
    const colors = Array.from(witness, Number);
    assert.ok(checkColoring(graph, colors));
    const group = groups[index];
    if (!bank.has(group)) bank.set(group, []);
    bank.get(group).push({ index, arm, colors: new Map(graph.points.map((point, i) => [pointKey(point), colors[i]])) });
  }
}

function canonical(partial) {
  const palette = new Map();
  return partial.map(color => {
    if (color === -1) return "-";
    if (!palette.has(color)) palette.set(color, palette.size);
    return palette.get(color);
  }).join("");
}

function project(index) {
  const keys = graphs[index].points.map(pointKey);
  const donors = (bank.get(groups[index]) ?? []).map(({ index: donor, arm, colors }) => {
    const partial = keys.map(key => colors.get(key) ?? -1);
    const missing = partial.flatMap((color, vertex) => color === -1 ? [vertex] : []);
    assert.ok(missing.length >= 1 && missing.length <= 3);
    return { donor, arm, partial, missing };
  }).sort((a, b) => a.missing.length - b.missing.length || a.donor - b.donor || a.arm.localeCompare(b.arm, "en"));
  const seen = new Set();
  return donors.filter(({ partial }) => {
    const key = canonical(partial);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function blockers(graph, { partial, missing }) {
  const blocked = [];
  for (const vertex of missing) {
    const colors = [[], [], [], []];
    for (const [u, v] of graph.edges) {
      const neighbor = u === vertex ? v : v === vertex ? u : -1;
      if (neighbor >= 0 && partial[neighbor] !== -1) colors[partial[neighbor]].push(neighbor);
    }
    if (colors.every(neighbors => neighbors.length)) blocked.push({ vertex, neighborsByColor: colors });
  }
  return blocked;
}

function evaluate(index) {
  const graph = graphs[index];
  const projections = project(index);
  const row = { index, distinctProjections: projections.length, tried: 0,
    closestMissing: projections[0]?.missing.length ?? null, status: "no-donor" };
  if (projections.length === 0) return { row };
  row.status = "unresolved";
  assert.ok(row.closestMissing <= 2);
  const counts = new Map();
  for (const donor of projections) {
    row.tried++;
    const witness = completePartialColoring(graph, donor.partial);
    if (witness) {
      Object.assign(row, { status: "extended", donor: donor.donor, arm: donor.arm, missing: donor.missing,
        witness: witness.join("") });
      return { row };
    }
    donor.blockers = blockers(graph, donor);
    for (const { vertex } of donor.blockers) counts.set(vertex, (counts.get(vertex) ?? 0) + 1);
  }
  const [maximum] = [...counts].sort(([a, m], [b, n]) => n - m || a - b);
  if (maximum) row.repeated = { vertex: maximum[0], count: maximum[1] };
  return { row, projections };
}

function repair({ row, projections }) {
  const graph = graphs[row.index];
  const { vertex, count } = row.repeated;
  const sample = { index: row.index, vertex, count, attempts: [], status: "unresolved" };
  for (const donor of projections) {
    if (!donor.blockers.some(block => block.vertex === vertex)) continue;
    const attempt = { donor: donor.donor, arm: donor.arm, blockers: donor.blockers, status: "no-witness" };
    sample.attempts.push(attempt);
    const found = completeColorNeighborhood(graph, donor.partial, plan.repair.nodesPerDonor, plan.repair.radius);
    if (!found) continue;
    Object.assign(attempt, { status: "repaired", nodes: found.nodes, neighborhoodVertices: found.neighborhoodVertices,
      witness: found.witness.join("") });
    sample.status = "repaired";
    break;
  }
  return sample;
}

const targets = replay.followUp.unresolved;
assert.equal(targets.length, 367);
const evaluated = targets.map(evaluate);
const rows = evaluated.map(({ row }) => row);
const sample = evaluated
  .filter(({ row }) => row.status === "unresolved" && row.repeated?.count >= plan.repair.minimumRepeats)
  .sort((a, b) => b.row.repeated.count - a.row.repeated.count || a.row.index - b.row.index)
  .slice(0, plan.repair.cases).map(repair);
const extended = rows.filter(row => row.status === "extended").map(row => row.index);
const repaired = sample.filter(row => row.status === "repaired").map(row => row.index);
const noDonor = rows.filter(row => row.status === "no-donor").length;
assert.equal(noDonor, 50);
const closed = new Set([...extended, ...repaired]);
console.log(JSON.stringify({ key: plan.key, planSha256: sha256(planRaw), pairedCasesSha256: plan.pairedCasesSha256,
  pairedReplaySha256: plan.pairedReplaySha256, eligible: rows.length - noDonor,
  projectionCalls: rows.reduce((total, row) => total + row.tried, 0), extended, repaired,
  unresolved: targets.filter(index => !closed.has(index)), rows, sample }, null, 2));
