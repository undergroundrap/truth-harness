import { readFileSync } from "node:fs";
import { prepareRawSortingProof } from "./sorting-network-sat-proof.mjs";

export const sortingModelSource = name =>
  readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
    .replaceAll("\r\n", "\n");

export function prepareFixedFirstSortingProof(query, dimacs, lrat) {
  const raw = prepareRawSortingProof(query, dimacs, lrat, "normalized", "batch");
  if (query.prefix.length !== 1) throw new Error("Expected one fixed first comparator");
  const [i, j] = query.prefix[0];
  const { wires, slots } = query;
  const theorem = "fixed_first_lower_bound";
  const extension = `
${sortingModelSource("FirstComparator")}

open TruthHarness.Sorting.FirstComparator

theorem ${theorem} :
    ∀ net : Network ${wires}, net.length ≤ ${slots + 1} → ¬Sorts Nat.le net := by
`;
  const proof = `  intro net budget sorts
  have hs := sorts_nat_sorts_bits sorts
  cases net with
  | nil => exact emptyNetworkFails (⟨${i}, ${j}, by decide⟩ : Comparator ${wires}) hs
  | cons initial tail =>
    obtain ⟨normal, same, sorted⟩ := normalizeFirst ⟨${i}, ${j}, by decide⟩ initial tail hs
    have hlen : normal.length ≤ ${slots} := by simp only [List.length_cons] at budget; omega
    have hsort : Sorts Nat.le (claimedPrefix ++ normal) :=
      zero_one (le := Nat.le) Nat.le_trans Nat.le_total sorted
    exact bounded_tail.2 normal hlen hsort
`;
  return {
    ...raw,
    theorem,
    challenge: raw.challenge + extension + "  sorry\n",
    solution: raw.solution + extension + proof,
  };
}
