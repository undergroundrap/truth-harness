import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const lean = "../../../docs/examples/lean-sorting-network/";
const dependencies = ["Rup", "Network", "OneStep", "PackedConstruction", "EndGame", "Normalization"];
const model = dependencies.map(name => read(lean + name + ".lean").trimEnd()).join("\n\n") + "\n\n";
const challenge = model + read("Challenge.lean");
const solution = model + read(lean + "TerminalNormalization.lean");
const disjoint = "(∀ other ∈ after, Disjoint c other) → ";
assert.ok(challenge.includes(disjoint));
const wrongStatement = challenge.replace(disjoint, "");
const receipt = json("receipt.json");
assert.equal(receipt.theorem, "TruthHarness.Sorting.Normalization.normalizeTerminal");
assert.equal(receipt.status, "accepted");
assert.equal(sha256(challenge), receipt.challenge_sha256);
assert.equal(sha256(solution), receipt.submitted_source_sha256);
assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
const rejection = json("statement-control.json");
assert.deepEqual(rejection, { status: "rejected", stage: "compare", exit: 1 });
const measurements = json("measurements.json");
assert.equal(measurements.theorem, receipt.theorem);
assert.ok(measurements.exportBytes > 0 && measurements.exportBytes <= 16 * 1024 * 1024);
for (const name of receipt.kernels) {
  const stage = measurements[name];
  assert.equal(stage.exit, 0);
  assert.ok(stage.milliseconds > 0 && stage.milliseconds <= 60_000);
  assert.ok(stage.peakBytes > 0 && stage.peakBytes <= 1024 * 1024 * 1024);
}

const [mode, out] = process.argv.slice(2);
if (mode === "--sources" && out) {
  for (const [name, source] of Object.entries({ challenge, solution, wrongStatement })) {
    writeFileSync(join(out, name + ".lean"), source, { flag: "wx" });
  }
} else if (mode === undefined) {
  const plan = json("plan.json");
  const trials = json("solver-observations.json");
  assert.equal(trials.length, plan.arms.length * plan.cases.length);
  const observed = plan.cases.map((sample, index) => {
    const pair = trials.filter(trial => trial.case === index);
    assert.deepEqual(pair.map(row => row.arm), plan.arms);
    for (const arm of pair) {
      assert.equal(arm.status, sample.expected);
      assert.ok(arm.peakBytes > 0 && arm.peakBytes <= plan.limits.memoryBytes);
      assert.ok(arm.rounds > 0 && arm.rounds <= plan.limits.rounds);
      if (arm.status === "candidate") {
        assert.deepEqual(checkSortingNetwork(sample.wires, [...sample.prefix, ...arm.tail]), arm.checked);
        assert.equal(arm.checked.sorts, true);
      }
    }
    return { key: sample.key, arms: pair.map(({ arm, status, rounds, lratBytes }) => ({ arm, status, rounds, lratBytes })) };
  });
  console.log(JSON.stringify({ status: "replayed", proof: receipt, rejection, measurements, observed, globalTarget: "unresolved" }, null, 2));
} else {
  throw new Error("Choose --sources with a writable directory, or omit options to compare evidence");
}
