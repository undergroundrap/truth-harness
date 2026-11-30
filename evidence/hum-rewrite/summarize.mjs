import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [output, observations] = process.argv.slice(2);
assert.ok(output, "Expected MEASUREMENT_OUTPUT and optionally SAVED_TIMINGS");
const read = path => readFileSync(path, "utf8");
const local = name => new URL(name, import.meta.url);
const digest = data => createHash("sha256").update(data).digest("hex");
const rawPlan = read(local("plan.json"));
const plan = JSON.parse(rawPlan);
const inputs = JSON.parse(read(join(output, "input-receipt.json")));
assert.equal(inputs.key, plan.key);
assert.equal(inputs.planSha256, digest(rawPlan));
assert.equal(inputs.sourceCommit, plan.source.commit);
assert.deepEqual(inputs.sourceSha256, plan.source.sha256);
const machine = read(local("machine/Challenge.lean"));

const emitted = {};
for (const variant of ["baseline", "candidate"]) {
  const folder = join(output, variant);
  const object = readFileSync(join(folder, "majority.o"));
  const expected = read(local("elf/" + variant + ".hex")).trimEnd();
  assert.equal(object.toString("hex"), expected, "Fresh ELF bytes changed for " + variant);
  const code = readFileSync(join(folder, "majority.bin"));
  const codeDeclaration = new RegExp("^def " + variant + "Bytes : List Nat := \\[([^\\]\\n]+)\\]$", "mu");
  const literal = codeDeclaration.exec(machine);
  assert.ok(literal, "Missing machine theorem input");
  assert.equal(literal[1], Array.from(code, byte => "0x" + byte.toString(16).padStart(2, "0")).join(", "));
  const assembly = read(join(folder, "instructions.txt"));
  const relocations = read(join(folder, "relocations.txt"));
  assert.ok(!relocations.includes("RELOCATION RECORDS FOR"));
  const instructionCount = Number(read(join(folder, "instructions-count.txt")));
  assert.ok(Number.isInteger(instructionCount) && instructionCount > 0);
  assert.equal(code.length, Number(read(join(folder, "code-bytes.txt"))));
  assert.equal(digest(code), read(join(folder, "majority.sha256")).split(/\s/u)[0]);
  const tested = /^test result: ok\. 1 passed; 0 failed;/mu.test(read(join(folder, "tests.txt")));
  assert.ok(tested, "The pinned crate regression failed");
  emitted[variant] = { objectBytes: object.length, objectSha256: digest(object), codeBytes: code.length,
    codeSha256: digest(code), codeHex: code.toString("hex"), instructionCount,
    assemblySha256: digest(assembly), codeRelocations: 0, pinnedTestsPassed: tested };
}

const timingFile = observations ?? join(output, "timing.json");
const timingRaw = read(timingFile);
const rows = JSON.parse(timingRaw);
assert.equal(rows.length, plan.measurement.payloads.length * plan.measurement.rounds);
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const pairedTiming = plan.measurement.payloads.map(({ bytes, iterations }, i) => {
  const matched = rows.slice(i * plan.measurement.rounds, (i + 1) * plan.measurement.rounds);
  for (const [round, row] of matched.entries()) {
    assert.equal(row.bytes, bytes);
    assert.equal(row.iterations, iterations);
    assert.equal(row.round, round);
    assert.ok(Number.isSafeInteger(row.baselineNs) && row.baselineNs > 0);
    assert.ok(Number.isSafeInteger(row.candidateNs) && row.candidateNs > 0);
  }
  const ratios = matched.map(({ baselineNs, candidateNs }) => candidateNs / baselineNs);
  return { bytes, iterations, rounds: matched.length,
    baselineMedianNs: median(matched.map(({ baselineNs }) => baselineNs)),
    candidateMedianNs: median(matched.map(({ candidateNs }) => candidateNs)),
    ratioMedian: median(ratios), ratioMin: Math.min(...ratios), ratioMax: Math.max(...ratios) };
});
const compiler = read(join(output, "rustc.txt"));
assert.ok(compiler.split("\n").includes("commit-hash: " + plan.measurement.rustcCommit));
const cases = [{ id: plan.key.split("/")[1], statement: "Hum's factored SHA-256 majority returns its original word on every u32 input triple." }];
console.log(JSON.stringify({ status: "measured", key: inputs.key, cases, inputs, emitted, timingSha256: digest(timingRaw),
  pairedTiming, compiler: compiler.trimEnd(), cpu: read(join(output, "cpu.txt")).split(":")[1].trim() }, null, 2));
