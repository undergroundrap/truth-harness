namespace TruthHarness.Sorting.Normalization
theorem normalizeTerminal {n : Nat} (fixed original : Network n) (slots : Nat)
    (budget : original.length ≤ slots) (good : Sorts bitLE (fixed ++ original)) :
    ∃ tail, Canonical fixed tail slots ∧
      ∀ before c after, tail = before ++ c :: after →
        (∀ other ∈ after, Disjoint c other) → c.low.val + 1 = c.high.val := by sorry

end TruthHarness.Sorting.Normalization
