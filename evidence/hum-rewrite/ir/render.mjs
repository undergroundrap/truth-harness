import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [baseline, candidate, output] = process.argv.slice(2);
assert.ok(baseline && candidate && output, "Expected BASELINE_EMISSION CANDIDATE_EMISSION FRESH_OUTPUT");
const read = path => readFileSync(path, "utf8");
const digest = value => createHash("sha256").update(value).digest("hex");
const llvmName = "%[-a-zA-Z_0-9.$]+";
const localPattern = new RegExp(llvmName, "gu");
const definition = new RegExp("^  (" + llvmName + ") = ", "u");
const bitInstruction = new RegExp("^  (" + llvmName + ") = (and|or|xor) i32 (" + llvmName + "), (" + llvmName + ")$", "u");
const bodyPattern = /^define [^\n]*@(_ZN10hum_sha25614digest_checked17h[a-f0-9]+E)\([^\n]* \{\n([\s\S]*?)^\}/mu;
const bits = { and: "&&&", or: "|||", xor: "^^^" };
const bitOps = { and: ".bitAnd", or: ".bitOr", xor: ".bitXor" };
const portOrder = ["a", "b", "c"];
const interfaceName = "@truth_harness_majority_slice";

function extract(module) {
  assert.ok(!module.includes(interfaceName));
  const match = bodyPattern.exec(module);
  assert.ok(match, "The pinned digest_checked definition is missing");
  const [, symbol, body] = match;
  assert.ok(!body.includes("%th.v."));
  const lines = body.split("\n");
  const inputs = new Map(portOrder.map(port => {
    const pattern = new RegExp("^  (%" + port + "\\.sroa\\.[-a-zA-Z_0-9.$]+) = phi i32 ", "u");
    const anchors = lines.filter(line => pattern.test(line));
    assert.equal(anchors.length, 1, "Expected one round input for " + port);
    const [, name] = pattern.exec(anchors[0]);
    return [name, port];
  }));
  const operations = new Map();
  for (const [i, line] of lines.entries()) {
    const instruction = bitInstruction.exec(line);
    if (!instruction) continue;
    const [, result, op, left, right] = instruction;
    operations.set(result, { i, op, left, right });
  }
  const root = "%majority.i";
  const slice = new Set();
  const leaves = new Set();
  function expression(name, before) {
    if (inputs.has(name)) {
      leaves.add(name);
      const port = inputs.get(name);
      return { word: port, bit: port };
    }
    const entry = operations.get(name);
    assert.ok(entry && entry.i < before, "Unsupported majority operand " + name);
    slice.add(entry.i);
    const left = expression(entry.left, entry.i);
    const right = expression(entry.right, entry.i);
    return { word: "(" + left.word + " " + bits[entry.op] + " " + right.word + ")",
      bit: "(applyBit " + bitOps[entry.op] + " " + left.bit + " " + right.bit + ")" };
  }

  const formula = expression(root, lines.length);
  assert.equal(leaves.size, portOrder.length);
  const sequence = [...slice].sort((a, b) => a - b);
  const start = sequence[0];
  assert.equal(sequence.length, 4);
  assert.ok(sequence.every((at, i) => at === start + i), "Expected a contiguous bitwise region");
  const temporaries = new Set(sequence.slice(0, -1).map(i => definition.exec(lines[i])[1]));
  const outside = lines.filter((_, i) => !slice.has(i));
  for (const line of outside) {
    assert.ok(!(line.match(localPattern) ?? []).some(name => temporaries.has(name)), "A slice temporary escapes");
  }
  const sinks = outside.filter(line => (line.match(localPattern) ?? []).includes(root));
  assert.equal(sinks.length, 1);
  assert.match(sinks[0], / = add i32 /u);
  const args = [...inputs.keys()].map(name => "i32 " + name).join(", ");
  const abstract = lines.slice();
  abstract.splice(start, sequence.length, "  " + root + " = call i32 " + interfaceName + "(" + args + ")");
  const names = new Map();
  for (const line of abstract) {
    const defined = definition.exec(line);
    if (!defined) continue;
    const [, local] = defined;
    assert.ok(!names.has(local));
    names.set(local, "%th.v." + names.size);
  }
  // Rename only locals defined in this body. Labels, parameters, globals,
  // intrinsics, type annotations, operands and metadata remain in the comparison.
  const normalized = abstract.join("\n").replace(localPattern, name => names.get(name) ?? name);
  const bodyStart = match.index + match[0].indexOf("\n") + 1;
  const normalizedModule = module.slice(0, bodyStart) + normalized + module.slice(bodyStart + body.length);
  assert.notEqual(normalizedModule, module);
  return { symbol, formula, normalizedModule, outputLine: lines[sequence.at(-1)], consumer: sinks[0],
    slice: sequence.map(i => lines[i]), ports: [...inputs.keys()] };
}

function readVariant(directory) {
  const module = read(join(directory, "hum_sha256.ll"));
  const region = extract(module);
  const symbols = read(join(directory, "symbols.txt")).split("\n");
  const row = symbols.find(line => line.endsWith(" T " + region.symbol));
  assert.ok(row, "The strong digest_checked text symbol is missing");
  const codeBytes = Number.parseInt(row.trim().split(/\s+/u)[1], 16);
  assert.ok(Number.isSafeInteger(codeBytes) && codeBytes > 0);
  const object = readFileSync(join(directory, "hum_sha256.o"));
  return { module, region, codeBytes, objectSha256: digest(object) };
}

const before = readVariant(baseline);
const after = readVariant(candidate);
assert.equal(after.region.symbol, before.region.symbol);
assert.equal(after.region.normalizedModule, before.region.normalizedModule, "IR outside the pure majority region changed");

const outsideMutation = after.module.replace(/^  %41 = add i32 /mu, "  %41 = sub i32 ");
assert.notEqual(outsideMutation, after.module);
const changedOutside = extract(outsideMutation);
assert.notEqual(changedOutside.normalizedModule, before.region.normalizedModule);

const badOutput = after.region.outputLine.replace(" = or i32 ", " = xor i32 ");
assert.notEqual(badOutput, after.region.outputLine);
const changedInside = extract(after.module.replace(after.region.outputLine, badOutput));
assert.equal(changedInside.normalizedModule, before.region.normalizedModule);
assert.notEqual(changedInside.formula.word, after.region.formula.word);

function save(name, value) {
  writeFileSync(join(output, name), value, { flag: "wx" });
}
const defs = [
  "import Init.Data.BitVec.Lemmas",
  "",
  "namespace HumMajorityIr",
  "",
  "def original (a b c : BitVec 32) : BitVec 32 := " + before.region.formula.word,
  "def candidate (a b c : BitVec 32) : BitVec 32 := " + after.region.formula.word,
  "def changed (a b c : BitVec 32) : BitVec 32 := " + changedInside.formula.word,
  "",
  "theorem inlinedMajority :",
  "    (∀ a b c : BitVec 32, original a b c = candidate a b c) ∧",
  "    original 1 1 1 = 1 ∧ changed 1 1 1 = 0 := by",
  ""
].join("\n");
const proof = [
  "  refine ⟨?_, ?_, ?_⟩",
  "  · intro a b c",
  "    apply BitVec.eq_of_getLsbD_eq_iff.mpr",
  "    intro bit _",
  "    simp only [original, candidate, BitVec.getLsbD_and, BitVec.getLsbD_or, BitVec.getLsbD_xor]",
  "    cases a.getLsbD bit <;> cases b.getLsbD bit <;> cases c.getLsbD bit <;> rfl",
  "  · decide +kernel",
  "  · decide +kernel",
  ""
].join("\n");
save("Challenge.lean", defs + "  sorry\n\nend HumMajorityIr\n");
save("Solution.lean", defs + proof + "\nend HumMajorityIr\n");

const bitModel = read(new URL("BitModel.lean", import.meta.url));
const refinement = [
  bitModel,
  "namespace HumMajorityBitModel",
  "",
  "def original (a b c : Bit) : Bit := " + before.region.formula.bit,
  "def candidate (a b c : Bit) : Bit := " + after.region.formula.bit,
  "",
  "theorem refinement :",
  "    (∀ a b c : Bit, refines (original a b c) (candidate a b c) = true) ∧",
  "    original .one .undef .one = .undef ∧ candidate .one .undef .one = .one ∧",
  "    refines (candidate .one .undef .one) (original .one .undef .one) = false := by",
  ""
].join("\n");
const refinementProof = [
  "  refine ⟨?_, ?_, ?_, ?_⟩",
  "  · intro a b c",
  "    cases a <;> cases b <;> cases c <;> decide +kernel",
  "  · decide +kernel",
  "  · decide +kernel",
  "  · decide +kernel",
  ""
].join("\n");
save("RefinementChallenge.lean", refinement + "  sorry\n\nend HumMajorityBitModel\n");
save("RefinementSolution.lean", refinement + refinementProof + "\nend HumMajorityBitModel\n");

const packet = {
  status: "matched-context",
  theorem: "HumMajorityIr.inlinedMajority",
  symbol: before.region.symbol,
  normalizedModuleSha256: digest(before.region.normalizedModule),
  baseline: { llvmSha256: digest(before.module), objectSha256: before.objectSha256, digestCheckedBytes: before.codeBytes,
    ports: before.region.ports, slice: before.region.slice, consumer: before.region.consumer },
  candidate: { llvmSha256: digest(after.module), objectSha256: after.objectSha256, digestCheckedBytes: after.codeBytes,
    ports: after.region.ports, slice: after.region.slice, consumer: after.region.consumer },
  controls: { changedOutsideInstructionRejected: true, changedSliceStillMatchesContext: true }
};
save("context.json", JSON.stringify(packet, null, 2) + "\n");
