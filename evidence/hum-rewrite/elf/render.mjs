import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [out] = process.argv.slice(2);
assert.ok(out, "Expected FRESH_OUTPUT_DIRECTORY");
const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const machine = read("../machine/Challenge.lean");
const model = read("Model.lean");
const cases = ["baseline", "candidate"].map(name => {
  const object = read(name + ".hex").trimEnd();
  assert.match(object, /^(?:[0-9a-f]{2}){1072}$/u);
  const machineLine = machine.split("\n").find(line => line.startsWith("def " + name + "Bytes : List Nat := "));
  assert.ok(machineLine, "Missing trusted instruction list for " + name);
  return { name, object: object.match(/../gu).map(byte => "0x" + byte), machineLine };
});
const pageSize = 16;
function pageExpression(bytes, start) {
  return "([" + bytes.join(", ") + "] : List Nat)[offset - " + start + "]?.getD 0";
}

function baselineTree(bytes, start, stop, indent) {
  if (stop - start === pageSize) return indent + pageExpression(bytes.slice(start, stop), start);
  const mid = start + Math.floor((stop - start) / (pageSize * 2)) * pageSize;
  return indent + "if offset < " + mid + " then\n"
    + baselineTree(bytes, start, mid, indent + "  ") + "\n"
    + indent + "else\n" + baselineTree(bytes, mid, stop, indent + "  ");
}

const objects = cases.map(({ name, object, machineLine }, variant) => {
  assert.equal(object.length % pageSize, 0);
  let tree;
  if (variant === 0) tree = baselineTree(object, 0, object.length, "  ");
  else {
    const changed = [];
    const baseline = cases[0].object;
    for (let start = 0; start < object.length; start += pageSize) {
      const bytes = object.slice(start, start + pageSize);
      if (bytes.some((byte, i) => byte !== baseline[start + i])) {
        changed.push({ start, bytes });
      }
    }
    assert.ok(changed.length > 0);
    tree = changed.reduceRight((fallback, { start, bytes }) => {
      return "  if " + start + " ≤ offset ∧ offset < " + (start + pageSize) + " then\n    "
        + pageExpression(bytes, start) + "\n  else\n" + fallback.replace(/^/gmu, "  ");
    }, "  baselineRead offset");
  }
  return "def " + name + "Read (offset : Nat) : Nat :=\n" + tree + "\n\n"
    + "def " + name + "Object : Object := ⟨" + object.length + ", " + name + "Read⟩\n" + machineLine;
}).join("\n\n");

const statement = model + "\nnamespace HumMajorityElf\n\n" + objects + "\n\n"
  + "theorem binding :\n"
  + "    extractMajority baselineObject = some baselineBytes ∧\n"
  + "    extractMajority candidateObject = some candidateBytes ∧\n"
  + "    extractMajority (changeByte baselineObject 4 1) = none ∧\n"
  + "    extractMajority (changeByte baselineObject 860 2) = none ∧\n"
  + "    extractMajority (changeByte baselineObject 256 12) = none := by\n";
for (const [file, proof] of [
  ["Challenge.lean", "  sorry"],
  ["Solution.lean", "  refine ⟨?_, ?_, ?_, ?_, ?_⟩ <;> decide +kernel"]
]) {
  writeFileSync(join(out, file), statement + proof + "\n\nend HumMajorityElf\n", { flag: "wx" });
}
