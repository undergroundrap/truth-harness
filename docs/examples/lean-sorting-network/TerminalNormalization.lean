namespace TruthHarness.Sorting.Normalization

open TruthHarness.Sorting.EndGame

private theorem moveToEnd {n : Nat} (front : Network n) (chosen : Comparator n) (suffix : Network n)
    (untouched : ∀ other ∈ suffix, Disjoint chosen other)
    (sorts : Sorts bitLE (front ++ chosen :: suffix)) :
    Sorts bitLE (front ++ suffix ++ [chosen]) := by
  induction suffix generalizing front with
  | nil => simpa using sorts
  | cons first rest ih =>
    have swapped := sortsCommute front rest chosen first (untouched first (List.mem_cons_self ..)) sorts
    have shifted : Sorts bitLE ((front ++ [first]) ++ chosen :: rest) := by
      simpa [List.append_assoc] using swapped
    have result := ih (front ++ [first]) (fun other present => untouched other (List.mem_cons_of_mem _ present)) shifted
    simpa [List.append_assoc] using result

theorem normalizeTerminal {n : Nat} (fixed original : Network n) (slots : Nat)
    (budget : original.length ≤ slots) (good : Sorts bitLE (fixed ++ original)) :
    ∃ tail, Canonical fixed tail slots ∧
      ∀ before c after, tail = before ++ c :: after →
        (∀ other ∈ after, Disjoint c other) → c.low.val + 1 = c.high.val := by
  let feasible len := ∃ tail : Network n, tail.length = len ∧ Sorts bitLE (fixed ++ tail)
  obtain ⟨short, ⟨witness, length, sorted⟩, minimal⟩ := minNat feasible original.length ⟨original, rfl, good⟩
  obtain ⟨tail, canonical⟩ := normalize fixed witness short (Nat.le_of_eq length) sorted
  have total := Nat.le_trans (minimal original.length ⟨original, rfl, good⟩) budget
  refine ⟨tail, ⟨Nat.le_trans canonical.length total, canonical.sorts, canonical.duplicateFree,
    canonical.orderedDisjoint, canonical.adjacentLast⟩, ?_⟩
  intro before chosen after decomposition untouched
  apply Classical.byContradiction
  intro notAdjacent
  have ordered : chosen.low.val < chosen.high.val := chosen.ordered
  have gap : chosen.low.val + 1 < chosen.high.val := by omega
  have thisSorts : Sorts bitLE ((fixed ++ before) ++ chosen :: after) := by
    simpa [decomposition, List.append_assoc] using canonical.sorts
  have endSorts : Sorts bitLE ((fixed ++ (before ++ after)) ++ [chosen]) := by
    simpa [List.append_assoc] using moveToEnd (fixed ++ before) chosen after untouched thisSorts
  have reduced := removeFinalNonadjacent (fixed ++ (before ++ after)) chosen gap endSorts
  have lower := minimal _ ⟨before ++ after, rfl, reduced⟩
  have upper := canonical.length
  rw [decomposition] at upper
  simp only [List.length_append, List.length_cons] at lower upper
  omega

end TruthHarness.Sorting.Normalization
