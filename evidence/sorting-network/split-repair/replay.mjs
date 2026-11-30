import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const chooseTwo = n => n * (n - 1) / 2;
const local = json("plan.json");
const wide = json("wide-plan.json");
const transferPlan = json("reuse-plan.json");
assert.equal(transferPlan.target, local.target);
const published = json("../frozen.json").cases.find(c => c.key === local.anchor);
assert.equal(published.wires, 14);
const baseline = published.layers.flat();
assert.equal(baseline.length, 51);
const original = json("../search-result.json").witnesses;
const twoEdit = JSON.parse(read("../neighborhood/observed.jsonl").trimEnd().split("\n").at(-1)).learned;
assert.equal(original.length, 64);
assert.equal(twoEdit.length, 169);
const counterexamples = local.firstScreen.nearMiss;
const sample = [...counterexamples, ...original.filter(word => !counterexamples.includes(word)).slice(0, 6)];
assert.equal(new Set(sample).size, 12);
const inputs = [...baseline.map(pair => pair.join(" ")), ...sample, ...original, ...twoEdit].join("\n") + "\n";
assert.equal(read("inputs.txt"), inputs);
const extended = [...sample, ...twoEdit.filter(word => !sample.includes(word)).slice(0, 12)];
assert.equal(new Set(extended).size, 24);
const extendedInputs = [...baseline.map(pair => pair.join(" ")), ...extended, ...original, ...twoEdit].join("\n") + "\n";
assert.equal(read("inputs-24.txt"), extendedInputs);

const replacements = chooseTwo(published.wires) - 1;
const schedulesIn = span => chooseTwo(span.end - span.begin) * replacements ** span.edits;
const measurements = json("measurements.json");

function result(name, plan) {
  assert.equal(plan.anchor, local.anchor);
  assert.equal(plan.target, local.target);
  assert.equal(plan.deleteIndex, 33);
  assert.deepEqual(plan.left, { begin: plan.firstUnchanged, end: plan.join, edits: 2 });
  assert.deepEqual(plan.right, { begin: plan.join, end: baseline.length - 1, edits: 2 });
  const records = read(name + ".jsonl");
  const [negative, positive, ...slices] = records.trimEnd().split("\n").map(JSON.parse);
  assert.deepEqual(negative, { control: "frozen witnesses", schedules: 4096, matched: 0 });
  assert.deepEqual(positive, { control: "sorted positive control", schedules: 4096, matched: 4096 });
  const end = slices.pop();
  assert.equal(end.status, "neighborhood-exhausted");
  assert.equal(end.left, schedulesIn(plan.left));
  assert.equal(end.right, schedulesIn(plan.right));
  assert.equal(end.scheduledPairs, end.left * end.right);
  assert.equal(end.sampleMatches, end.earlierScreened + end.adaptiveScreened + end.exactChecks);
  assert.equal(end.learned.length, Math.min(end.exactChecks, 192));
  assert.equal(new Set([...original, ...twoEdit, ...end.learned]).size, original.length + twoEdit.length + end.learned.length);
  let previous = { sampleMatches: 0, trieVisits: 0 };
  assert.equal(slices.length, Math.floor((end.right - 1) / 100000));
  for (const [i, slice] of slices.entries()) {
    assert.equal(slice.rightChecked, (i + 1) * 100000);
    assert.ok(slice.sampleMatches >= previous.sampleMatches && slice.sampleMatches <= end.sampleMatches);
    assert.ok(slice.trieVisits >= previous.trieVisits && slice.trieVisits <= end.trieVisits);
    previous = slice;
  }
  const observed = measurements[name];
  assert.equal(observed.exit, 0);
  assert.ok(observed.peakBytes <= plan.limits.memoryBytes);
  assert.ok(observed.wallMilliseconds <= 1000 * plan.limits.seconds);
  return { ...end, observedSha256: sha256(records), measurement: observed };
}

const a = result("local", local);
const b = result("wide", wide);
const transfer = result("local-24", local);
assert.equal(transfer.scheduledPairs, a.scheduledPairs);
assert.ok(transfer.sampleMatches <= a.sampleMatches);
assert.equal(b.scheduledPairs, wide.expectedScheduledPairs);
const overlap = schedulesIn({ begin: local.left.begin, end: wide.left.end, edits: 2 }) * schedulesIn(local.right);
assert.equal(overlap, wide.overlapWithFirstScope);
console.log(JSON.stringify({
  status: "replayed",
  target: local.target,
  localPlanSha256: sha256(read("plan.json")),
  widePlanSha256: sha256(read("wide-plan.json")),
  reusePlanSha256: sha256(read("reuse-plan.json")),
  local: a,
  wide: b,
  transfer,
  distinctScheduledPairs: a.scheduledPairs + b.scheduledPairs - overlap,
  globalTarget: "unresolved"
}, null, 2));
