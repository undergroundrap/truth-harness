import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { rupModelSource, sha256 } from "../../../tools/rup-proof.mjs";

const [case2, case3, output] = process.argv.slice(2);
assert.ok(case2 && case3 && output, "Expected the two frozen split plans and an empty output directory");
const read = path => readFileSync(path, "utf8");
const inputs = [case2, case3].map((path, index) => {
  const raw = read(path);
  const plan = JSON.parse(raw);
  assert.equal(plan.case, `case${index + 2}`);
  assert.deepEqual(plan.children.map(child => child.firstLiteral), [plan.firstSplit, -plan.firstSplit]);
  assert.equal(plan.branches.length, 4);
  return { plan, sha256: sha256(raw) };
});
const list = parts => `[${parts.join(", ")}]`;
const definitions = inputs.map(({ plan }, i) =>
  `def caseTree${i} : CubeTree := .split ${plan.firstSplit - 1}` +
  ` (.split ${plan.children[0].split - 1} .leaf .leaf) (.split ${plan.children[1].split - 1} .leaf .leaf)\n`).join("");
const matches = inputs.map(({ plan }, i) => `caseTree${i}.cubes = ` +
  list(plan.branches.map(({ cube }) => list(cube.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`))))).join(" ∧\n    ");
const source = [rupModelSource(), read(new URL("../../../docs/examples/lean-sorting-network/RupCubes.lean", import.meta.url))]
  .join("\n").replaceAll("\r\n", "\n");
const claim = source + `\nopen TruthHarness.Rup\n\n${definitions}
theorem g449_split_coverage : ${matches} ∧
    (∀ (formula : Formula) (tree : CubeTree),
      (∀ cube ∈ tree.cubes, Formula.Unsat (assumeCube formula cube)) → Formula.Unsat formula) := by
`;
writeFileSync(join(output, "challenge.lean"), claim + "  sorry\n", { flag: "wx" });
writeFileSync(join(output, "solution.lean"), claim +
  "  exact ⟨by decide +kernel, by decide +kernel, fun _ tree complete => unsat_of_cube_tree tree complete⟩\n", { flag: "wx" });
console.log(JSON.stringify(inputs.map(({ plan, sha256: hash }) => ({ case: plan.case, sha256: hash }))));
