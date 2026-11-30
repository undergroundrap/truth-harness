import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { compareWord } from "../../../../tools/sorting-network-output-set-proof.mjs";
import { runCase } from "../../../../tools/sorting-network-sat.mjs";
import { normalized } from "../../../../tools/sorting-network-sat-pruning.mjs";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const plan = read("plan.json");
const [index, arm, out] = process.argv.slice(2);
const query = plan.cases[Number(index)];
assert.ok(query && plan.arms.includes(arm));
const { wires, layers } = read("../../frozen.json").cases.find(c => c.key === plan.baseline);
const prefix = layers.flat().slice(0, query.prefix);
const mask = 2 ** wires - 1;
const outputs = new Map();
for (let word = 0; word <= mask; word += 1) {
  const result = prefix.reduce(compareWord, word);
  if (result === 0 || (result | (result - 1)) === mask) continue;
  if (!outputs.has(result)) outputs.set(result, word);
}
assert.equal(outputs.size, query.outputs);
const key = `${plan.target}/prefix-${query.prefix}-plus-${query.slots}`;
const initialTests = arm === "cold" ? [] : [...outputs.values()];
const start = Date.now();
const result = runCase({ key, wires, prefix, slots: query.slots }, plan.limits, {
  out, encoding: normalized, initialTests,
  onRound: (round, row) => console.log(JSON.stringify({ round, ...row })),
});
const peak = Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8").trim());
const datum = { ...result, arm, initialTests, expected: query.expected, cgroupPeakBytes: peak, processMillis: Date.now() - start };
writeFileSync(out + "/result.json", JSON.stringify(datum, null, 2) + "\n");
console.log(JSON.stringify({ key, arm, status: result.status, reason: result.reason, rounds: result.rounds.length, proofBytes: result.lratBytes, peak }));
