import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const frozen = read("plan.json");
const planSha256 = sha256(frozen);
assert.equal(planSha256, "50f5ce3fb7bc2018e2f38f3af4aa1ad56619546798febffad997cf0143debcc5");
const plan = JSON.parse(frozen);
const { wires, layers } = JSON.parse(read("../frozen.json")).cases.find(item => item.key === plan.baseline);
const baseline = layers.flat();
const seeds = JSON.parse(read("../search-result.json")).witnesses;
const inputs = baseline.map(c => c.join(" ")).concat(seeds).join("\n") + "\n";
assert.equal(read("inputs.txt"), inputs);
assert.equal(new Set(seeds).size, 64);
const observed = read("observed.jsonl");
const observedSha256 = sha256(observed);
assert.equal(observedSha256, "1d415cade42b78e542b427e003b62d35ab414f69e0bf0dc7863b584b5dc0dc26");
const records = observed.trimEnd().split("\n").map(JSON.parse);
const end = records.pop();
assert.equal(end.status, "neighborhood-exhausted");
assert.equal(records.length, baseline.length);
const positions = baseline.length - 1;
const replacements = wires * (wires - 1) / 2 - 1;
const perDeletion = positions * (positions - 1) / 2 * replacements ** 2;
const totals = { evaluations: 0, frozenScreened: 0, learnedScreened: 0, exactChecks: 0 };
for (const [i, row] of records.entries()) {
  assert.equal(row.deletion, i);
  assert.equal(row.evaluations, perDeletion);
  assert.equal(row.evaluations, row.frozenScreened + row.learnedScreened + row.exactChecks);
  for (const name of Object.keys(totals)) {
    assert.ok(Number.isSafeInteger(row[name]) && row[name] >= 0);
    totals[name] += row[name];
  }
}
assert.equal(totals.evaluations, plan.maxCandidateEvaluations);
assert.equal(end.learned.length, totals.exactChecks);
assert.ok(end.learned.length <= 192);
assert.ok(end.learned.every(word => Number.isInteger(word) && word >= 0 && word < 2 ** wires));
assert.equal(new Set([...seeds, ...end.learned]).size, seeds.length + end.learned.length);

console.log(JSON.stringify({ status: "replayed", target: plan.target, planSha256, observedSha256,
  completedDeletionSlices: records.length, ...totals, learnedWords: end.learned.length,
  candidateFound: false, globalTarget: "unresolved" }, null, 2));
