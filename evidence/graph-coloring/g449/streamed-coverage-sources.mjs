import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { rupModelSource, sha256 } from "../../../tools/rup-proof.mjs";

const [bindingFile, output] = process.argv.slice(2);
assert.ok(bindingFile && output, "Expected a checked G449 component binding and an empty output directory");
const raw = readFileSync(bindingFile, "utf8");
const binding = JSON.parse(raw);
assert.equal(binding.status, "parts-bound");
assert.equal(binding.baseSha256, "289d6b5d6922264a38075fc39ea42eab19044ff4b006a5c1b6fe475363bc2e62");
const cubes = binding.branches.map(({ name, cube }, index) => {
  assert.equal(name, `case${index + 1}`);
  return cube;
});
assert.equal(cubes.length, 6);
assert.deepEqual(binding.coverage.negatedCubes, cubes.map(cube => cube.map(literal => -literal)));

const list = items => `[${items.join(", ")}]`;
const leanClauses = clauses => list(clauses.map(row => list(row.map(literal => {
  assert.ok(Number.isSafeInteger(literal) && literal !== 0 && Math.abs(literal) <= binding.variables);
  return `(${Math.abs(literal) - 1}, ${literal > 0})`;
}))));
const models = ["RupCubes", "RupCoverage"].map(name =>
  readFileSync(new URL(`../../../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8"));
const source = [rupModelSource(), ...models].join("\n\n").replaceAll("\r\n", "\n");
const statement = source + `
open TruthHarness.Rup

def concreteCubes : List Clause := ${leanClauses(cubes)}
def concreteNegations : List Clause := ${leanClauses(binding.coverage.negatedCubes)}

theorem streamed_case_coverage :
    concreteCubes.map negateCube = concreteNegations ∧
    (∀ (formula : Formula) (branch : Clause → Formula),
      (∀ cube ∈ concreteCubes, ∀ clause ∈ branch cube,
        ∃ source ∈ assumeCube formula cube, ∀ lit ∈ source, lit ∈ clause) →
      (∀ cube ∈ concreteCubes, Formula.Unsat (branch cube)) →
      Formula.Unsat (formula ++ concreteNegations) →
      Formula.Unsat formula) := by
`;

const proof = `  have negationsExact : concreteCubes.map negateCube = concreteNegations := by decide +kernel
  refine ⟨negationsExact, ?_⟩
  intro formula branch subset finished coverage
  apply unsat_of_case_coverage (cubes := concreteCubes)
  · intro cube member
    exact unsat_of_subformula (subset cube member) (finished cube member)
  · rwa [negationsExact]
`;

writeFileSync(join(output, "challenge.lean"), statement + "  sorry\n", { flag: "wx" });
writeFileSync(join(output, "solution.lean"), statement + proof, { flag: "wx" });
console.log(JSON.stringify({ cubes: cubes.length, bindingSha256: sha256(raw),
  challengeSha256: sha256(statement + "  sorry\n"), solutionSha256: sha256(statement + proof) }));
