import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { decisionPhases, replayGuardedSearch } from "./guarded-search.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
const saved = name => read(new URL(name, import.meta.url));
const [mode, coordinatesFile, scopeFile, input, output] = process.argv.slice(2);
assert.ok(mode && coordinatesFile && scopeFile && input);
const { coordinates, graph } = checkG449(read(coordinatesFile));
const scope = freezeScope(coordinates, graph);
const { cases, ...descriptor } = scope;
assert.deepEqual(JSON.parse(read(scopeFile)), descriptor);
const plan = JSON.parse(saved("representative-search-plan.json"));
assert.equal(plan.orderedCasesSha256, scope.orderedCasesSha256);
const census = saved("frontier-447/rotation-score.json");
assert.equal(sha256(census), plan.rotationReceiptSha256);
const { unresolvedRepresentatives } = JSON.parse(census);
const selected = unresolvedRepresentatives.filter(index => index >= plan.firstEligibleCase).slice(0, plan.caseCount);
assert.equal(selected.length, plan.caseCount);
assert.ok(selected.every((index, i) => Number.isSafeInteger(index) && index < cases.length && (i === 0 || selected[i - 1] < index)));

if (mode === "--prepare") {
  assert.ok(output);
  const projection = JSON.parse(saved("guarded/projection.json"));
  const original = read(join(input, "schedule.txt"));
  assert.equal(sha256(original), projection.scheduleSha256);
  const formula = read(join(input, "guarded.cnf"));
  assert.equal(sha256(formula), projection.dimacsSha256);
  const [header, ...rows] = original.trimEnd().split("\n");
  const [p, kind, count, assumptions, variables] = header.split(" ");
  assert.deepEqual([p, kind, Number(count), rows.length], ["p", "cases", cases.length, cases.length]);
  const reducedSchedule = `p cases ${selected.length} ${assumptions} ${variables}\n` + selected.map((id, i) => {
    const [recorded, ...values] = rows[id].split(" ");
    assert.equal(Number(recorded), id);
    assert.equal(values.length, Number(assumptions));
    return [i, ...values].join(" ") + "\n";
  }).join("");
  writeFileSync(join(output, "schedule.txt"), reducedSchedule, { flag: "wx" });
  const phases = plan.seeds.map(seed => {
    const raw = saved(seed.source);
    assert.equal(sha256(raw), seed.sha256);
    const records = seed.source.endsWith(".jsonl") ? raw.trim().split("\n").map(line => JSON.parse(line)) : JSON.parse(raw).repairs;
    const record = records.find(entry => entry.index === seed.index);
    assert.match(record.witness, /^[0-3]+$/u);
    const candidateGraph = candidate(graph, scope, cases[seed.index]);
    const data = decisionPhases(candidateGraph, Array.from(record.witness, Number), projection.anchor);
    writeFileSync(join(output, `phases-${seed.index}.txt`), data, { flag: "wx" });
    return { seed: seed.index, sha256: sha256(data) };
  });
  console.log(JSON.stringify({ selected, dimacsSha256: projection.dimacsSha256, originalScheduleSha256: projection.scheduleSha256,
    reducedScheduleSha256: sha256(reducedSchedule), phases }, null, 2));
} else if (mode === "--replay") {
  const batch = { ...scope, cases: selected.map(index => cases[index]), candidateIndices: selected };
  console.log(JSON.stringify(replayGuardedSearch(graph, batch, read(input), output), null, 2));
} else throw new Error("Expected --prepare or --replay for the representative cases");
