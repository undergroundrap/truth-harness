import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [output] = process.argv.slice(2);
assert.ok(output);
const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const hex = read("native.hex").trimEnd();
assert.match(hex, /^(?:[0-9a-f]{2}){55}$/u);
const bytes = hex.match(/../gu);
assert.equal(bytes[7], "0f");
assert.equal(bytes[8], "8c");
const unsigned = bytes.slice();
unsigned[8] = "82";
const list = data => "[" + data.map(byte => "0x" + byte).join(", ") + "]";
const source = [
  read("MachineModel.lean"),
  "namespace HumSignMachine",
  "",
  "def actual : List Nat := " + list(bytes),
  "def unsigned : List Nat := " + list(unsigned),
  "",
  "def minusOne : BitVec 64 := BitVec.ofInt 64 (-1)",
  "",
  "theorem nativeTag :",
  "    (∀ word : BitVec 64, execute actual word = some (sourceTag word, 0, 1)) ∧",
  "    execute actual minusOne = some (0, 0, 1) ∧",
  "    execute unsigned minusOne = some (2, 0, 1) := by",
  ""
].join("\n");
const solution = [
  "  have onFlags (negative zero : Bool) : executeFlags actual negative zero =",
  "      some ((if negative then 0 else if zero then 1 else 2), 0, 1) := by",
  "    cases negative <;> cases zero <;> decide +kernel",
  "  refine ⟨?_, ?_, ?_⟩",
  "  · intro word",
  "    have sign : word.msb = true ↔ word.toInt < 0 := by",
  "      simpa [BitVec.slt] using (BitVec.slt_zero_iff_msb_cond (x := word)).symm",
  "    by_cases hneg : word.toInt < 0",
  "    · have hsign := sign.mpr hneg",
  "      simp [execute, onFlags, hsign, hneg, sourceTag]",
  "    · have hsign : word.msb = false := by",
  "        cases h : word.msb <;> simp_all",
  "      by_cases hzero : word = 0#64",
  "      · subst word",
  "        simp [execute, onFlags, sourceTag]",
  "      · have notZero : word.toInt ≠ 0 := by",
  "          intro equal",
  "          exact hzero (BitVec.eq_of_toInt_eq (equal.trans BitVec.toInt_zero.symm))",
  "        simp [execute, onFlags, hsign, hneg, hzero, notZero, sourceTag]",
  "  · decide +kernel",
  "  · decide +kernel",
  ""
].join("\n");
for (const [name, proof] of [["MachineChallenge.lean", "  sorry\n"], ["MachineSolution.lean", solution]]) {
  writeFileSync(join(output, name), source + proof + "\nend HumSignMachine\n", { flag: "wx" });
}
