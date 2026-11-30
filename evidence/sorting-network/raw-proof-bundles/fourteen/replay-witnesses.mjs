import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCase } from "../../../../tools/sorting-network-sat.mjs";
import { normalized } from "../../../../tools/sorting-network-sat-pruning.mjs";
import { compareWord } from "../../../../tools/sorting-network-output-set-proof.mjs";

const out = process.argv[2];
const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const plan = json("witness-plan.json");
const { wires, prefix, slots } = json("case/result.json");
assert.deepEqual([wires, prefix.length, slots], [14, 47, 3]);

const words = new Map();
const full = 2 ** wires - 1;
for (let input = 0; input <= full; input += 1) {
  const board = prefix.reduce(compareWord, input);
  if (board === 0 || (board | (board - 1)) === full) continue;
  if (!words.has(board)) words.set(board, input);
}
const tests = [...words.values()];
assert.deepEqual(tests, plan.representatives);

const attempts = [];
for (let mask = 1; mask < 2 ** tests.length; mask += 1) {
  const initialTests = tests.filter((_, i) => (mask & (1 << i)) !== 0);
  const dir = join(out, String(mask));
  mkdirSync(dir);
  const result = runCase({ key: plan.target, wires, prefix, slots }, plan.limits, { out: dir, encoding: normalized, initialTests });
  writeFileSync(join(dir, "result.json"), JSON.stringify(result, null, 2) + "\n");
  attempts.push({ mask, initialTests, status: result.status, lratBytes: result.lratBytes, last: result.rounds[0] });
}
const winner = attempts.filter(row => row.status === "unsat-log").sort((a, b) =>
  a.initialTests.length - b.initialTests.length || a.lratBytes - b.lratBytes || a.mask - b.mask)[0];
const observed = JSON.stringify({ winner, attempts }, null, 2) + "\n";
assert.deepEqual(JSON.parse(observed), json("witness-observations.json"));
writeFileSync(join(out, "summary.json"), observed, { flag: "wx" });
console.log(JSON.stringify(winner));
