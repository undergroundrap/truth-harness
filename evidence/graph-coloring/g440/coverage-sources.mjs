import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { rupModelSource, sha256 } from "../../../tools/rup-proof.mjs";

const [output] = process.argv.slice(2);
assert.ok(output, "Pass a fresh output directory");
const input = readFileSync(new URL("./certificate-inputs.json", import.meta.url), "utf8");
const { split } = JSON.parse(input);
const [left, right] = split.children;
const variables = [split.firstSplit, left.split, right.split];
assert.ok(variables.every(v => Number.isInteger(v) && v >= 1 && v <= 1760));
const [root, a, b] = variables.map(v => v - 1);
const cubes = split.branches.map(({ cube }) => {
  assert.equal(cube.length, 2);
  assert.ok(cube.every(lit => variables.includes(Math.abs(lit))));
  return "[" + cube.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`).join(", ") + "]";
}).join(", ");
const cubeModel = readFileSync(new URL("../../../docs/examples/lean-sorting-network/RupCubes.lean", import.meta.url), "utf8");
const claim = `${rupModelSource()}
${cubeModel}
open TruthHarness.Rup
def g440Tree : CubeTree := .split ${root} (.split ${a} .leaf .leaf) (.split ${b} .leaf .leaf)
theorem g440_cube_coverage :
    g440Tree.cubes = [${cubes}] ∧
    (∀ f : Formula, (∀ cube ∈ g440Tree.cubes, Formula.Unsat (assumeCube f cube)) → Formula.Unsat f) := by
`.replaceAll("\r\n", "\n");
writeFileSync(join(output, "challenge.lean"), claim + "  sorry\n", { flag: "wx" });
writeFileSync(join(output, "solution.lean"),
  claim + "  exact ⟨by decide +kernel, fun _ complete => unsat_of_cube_tree g440Tree complete⟩\n", { flag: "wx" });
console.log(JSON.stringify({ inputSha256: sha256(input), theorem: "g440_cube_coverage" }));
