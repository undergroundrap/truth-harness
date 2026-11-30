import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring, completeColorNeighborhood } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const seedLimit = 64;
const read = path => readFileSync(path, "utf8");
const args = process.argv.slice(2);
const wider = args[0] === "--wide";
const compareDistinct = wider || args[0] === "--distinct";
const radius = wider ? 3 : 2;
const nodeLimit = wider ? 2048 : 256;
const [coordinateFile, scopeFile, censusFile, output, ...paths] = compareDistinct ? args.slice(1) : args;
assert.ok(coordinateFile && scopeFile && censusFile && output && paths.length);
const { coordinates, graph } = checkG449(read(coordinateFile));
const scope = freezeScope(coordinates, graph);
const { cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopeFile)), descriptor);
const censusRaw = read(censusFile);
const census = JSON.parse(censusRaw);
assert.equal(census.orderedCasesSha256, scope.orderedCasesSha256);
const expected = new Set([...census.directlyChecked, ...census.transferred.map(({ index }) => index)]);
assert.equal(expected.size, census.excludedCases);

const bank = new Map();
function addWitnesses(records) {
  assert.ok(Array.isArray(records));
  for (const { index, witness } of records) {
    assert.ok(Number.isSafeInteger(index) && expected.has(index) && index >= 0 && index < cases.length);
    assert.match(witness, /^[0-3]+$/u);
    const instance = candidate(graph, scope, cases[index]);
    const colors = Array.from(witness, Number);
    assert.ok(checkColoring(instance, colors));
    if (bank.has(index)) continue;
    const original = new Array(graph.vertices).fill(-1);
    for (const [i, vertex] of instance.originals.entries()) original[vertex] = colors[i];
    bank.set(index, original);
  }
}

const inputs = paths.map(path => {
  const raw = read(path);
  const doc = JSON.parse(raw);
  if (!Array.isArray(doc)) assert.equal(doc.orderedCasesSha256, scope.orderedCasesSha256);
  const records = Array.isArray(doc) ? doc : doc.witnesses ?? doc.repairs;
  addWitnesses(records);
  return { sha256: sha256(raw), records: records.length };
});
addWitnesses(census.transferred);
assert.equal(bank.size, expected.size);
const seeds = [...bank];
const plan = { orderedCasesSha256: scope.orderedCasesSha256, censusSha256: sha256(censusRaw), inputs,
  seedIndices: [...bank.keys()], representatives: census.unresolvedRepresentatives, radius, nodeLimit, seedLimit,
  ...(compareDistinct ? { comparison: wider ? "wider-recoloring-neighborhood" : "palette-normalized-partial-colorings" } : {}) };

function rankSeeds(instance) {
  const inserted = instance.vertices - 1;
  const boundary = instance.edges.filter(([, v]) => v === inserted).map(([u]) => instance.originals[u]);
  const ranked = seeds.map(([index, colors]) => {
    const missing = instance.originals.filter(vertex => colors[vertex] === -1).length;
    const blocked = new Set(boundary.map(vertex => colors[vertex]).filter(color => color !== -1)).size;
    return { index, colors, missing, blocked };
  });
  ranked.sort((a, b) => a.missing - b.missing || a.blocked - b.blocked || a.index - b.index);
  return ranked.map(({ index, colors }) => [index, colors]);
}

function* projections(instance, ordered, distinct) {
  const seen = new Set();
  let returned = 0;
  for (const [source, colors] of ordered) {
    const partial = [...instance.originals.map(vertex => colors[vertex]), -1];
    if (distinct) {
      const renaming = new Map();
      const key = partial.map(color => {
        if (color === -1) return "-";
        if (!renaming.has(color)) renaming.set(color, renaming.size);
        return renaming.get(color);
      }).join("");
      if (seen.has(key)) continue;
      seen.add(key);
    }
    yield { source, partial };
    returned++;
    if (returned === seedLimit) return;
  }
}

function solve(arm) {
  const ranked = arm !== "default";
  const distinct = arm === "distinct";
  const witnesses = [];
  let attempts = 0;
  let nodesOnSuccess = 0;
  for (const index of plan.representatives) {
    assert.ok(Number.isSafeInteger(index) && cases[index] && !expected.has(index));
    const instance = candidate(graph, scope, cases[index]);
    const ordered = ranked ? rankSeeds(instance) : seeds;
    for (const { source, partial } of projections(instance, ordered, distinct)) {
      attempts++;
      const repaired = completeColorNeighborhood(instance, partial, nodeLimit, radius);
      if (!repaired) continue;
      assert.ok(checkColoring(instance, repaired.witness));
      nodesOnSuccess += repaired.nodes;
      witnesses.push({ index, source, ...repaired, witness: repaired.witness.join("") });
      break;
    }
  }
  return { orderedCasesSha256: scope.orderedCasesSha256, ranked, ...(distinct ? { distinct } : {}),
    attempts, nodesOnSuccess, witnesses };
}

function save(file, data) {
  writeFileSync(join(output, `${file}.json`), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
}

save("plan", plan);
for (const arm of compareDistinct ? ["ranked", "distinct"] : ["default", "ranked"]) {
  const start = performance.now();
  const result = solve(arm);
  const milliseconds = Math.ceil(performance.now() - start);
  save(arm, result);
  console.log(JSON.stringify({ arm, attempts: result.attempts, successes: result.witnesses.length, milliseconds }));
}
