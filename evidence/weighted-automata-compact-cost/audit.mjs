import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWeightedAutomataCertificate, replayWeightedAutomata } from "../../tools/weighted-automata-equivalence.mjs";

let seed = 0x789ab742;
const draw = limit => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % limit;
};
const sample = ["-3/2", "-1", "0", "0", "0", "1", "3/2", "2"];
const alphabet = ["a", "b"];
const make = n => {
  const row = () => Array.from({ length: n }, () => sample[draw(sample.length)]);
  return { initial: row(), transitions: alphabet.map(() => Array.from({ length: n }, row)), final: row() };
};
const source = [];
for (let i = 0; i < 512; i++) {
  const n = draw(3) + 1;
  const right = make(draw(3) + 1), left = make(n);
  const costs = [String(draw(4)), String(draw(4))];
  if (i % 8 === 0) source.push({ left, right: structuredClone(left), letter_costs: costs });
  else source.push({ left, right, letter_costs: costs });
}
const independent = spawnSync("python3", [fileURLToPath(new URL("audit.py", import.meta.url))], {
  encoding: "utf8", input: JSON.stringify(source), maxBuffer: 2 * 1024 * 1024
});
assert.equal(independent.status, 0, independent.stderr);
const rows = JSON.parse(independent.stdout);
const tally = { equivalent: 0, inequivalent: 0, free_letter_cases: 0, zero_minimum: 0, words: 0 };
for (const [index, block] of source.entries()) {
  const raw = JSON.stringify({ schema_version: "truth-harness.weighted-automata-equivalence.v0", alphabet, ...block });
  const found = findWeightedAutomataCertificate(raw);
  assert.equal(found.status, "accepted", JSON.stringify({ index, found }));
  const replay = replayWeightedAutomata(raw, JSON.stringify(found.certificate));
  assert.deepEqual(replay, found.verification);
  const [cost, words] = rows[index];
  tally.words += words;
  tally.free_letter_cases += Number(block.letter_costs.includes("0"));
  if (cost === null) {
    assert.equal(replay.conclusion, "equivalent", String(index));
    tally.equivalent++;
  } else {
    assert.equal(replay.conclusion, "inequivalent", String(index));
    assert.equal(replay.minimum_cost, String(cost), String(index));
    tally.inequivalent++;
    tally.zero_minimum += Number(cost === 0);
  }
}
console.log(JSON.stringify(tally));
