import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [output] = process.argv.slice(2);
assert.ok(output, "Pass a fresh directory");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const frozen = JSON.parse(read("normalized-inputs.json"));
assert.deepEqual(frozen.anchorVariables, [453, 1074, 1391]);
const vertex = frozen.splitVertex;
assert.ok(Number.isInteger(vertex) && vertex >= 0 && vertex < 440 && ![113, 268, 347].includes(vertex));
assert.deepEqual(frozen.colors, [1, 2, 3, 4].map(color => 4 * vertex + color));
const model = [
  "../../../docs/examples/lean-sorting-network/Rup.lean",
  "../../../docs/examples/lean-sorting-network/RupCubes.lean",
  "../../../docs/examples/lean-sorting-network/TraceVar.lean",
  "../../../docs/examples/lean-graph-coloring/ColoringCNF.lean",
  "../../../docs/examples/lean-graph-coloring/ColoringNormalization.lean",
].map(read).join("\n\n");
const statement = `
open TruthHarness.Rup TruthHarness.Coloring TruthHarness.Sorting.Trace
def g440SplitVertex : Fin 440 := ${vertex}

theorem g440_normalized_cover (edges : List (Edge 440))
    (ab : Adjacent edges 113 268) (ac : Adjacent edges 113 347) (bc : Adjacent edges 268 347) :
    ((∃ a : Nat → Bool, Formula.Holds a (encoding edges 4 ++ anchorRows (113 : Fin 440) 268 347)) ↔
      (∃ a : Nat → Bool, Formula.Holds a (normalizedEncoding edges 113 268 347))) ∧
    (∀ f : Formula, vertexClause 4 g440SplitVertex ∈ f →
      (∀ color : Fin 4, Formula.Unsat (assumeCube f [(pack g440SplitVertex.val color, true)])) →
      Formula.Unsat f) := by
`;
const proof = `  constructor
  · constructor
    · rintro ⟨a, holds⟩
      apply (normalized_satisfiable_iff edges 113 268 347 ab ac bc).mpr
      apply colorable_of_encoding (a := a)
      intro clause member
      exact holds clause (List.mem_append_left _ member)
    · rintro ⟨a, holds⟩
      refine ⟨a, ?_⟩
      intro clause member
      rcases List.mem_append.mp member with base | anchor
      · exact holds clause (List.mem_append_left _ (List.mem_append_left _ base))
      · exact holds clause (List.mem_append_right _ anchor)
  · intro f hasVertex closed a holds
    obtain ⟨_, member, value⟩ := holds _ hasVertex
    obtain ⟨color, _, rfl⟩ := List.mem_map.mp member
    apply closed color a
    apply holds_assumeCube holds
    intro lit inCube
    simp only [List.mem_singleton] at inCube
    subst lit
    exact value
`;
writeFileSync(join(output, "challenge.lean"), model + statement + "  sorry\n", { flag: "wx" });
writeFileSync(join(output, "solution.lean"), model + statement + proof, { flag: "wx" });
