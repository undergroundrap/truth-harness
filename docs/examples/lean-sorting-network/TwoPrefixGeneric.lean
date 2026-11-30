namespace TruthHarness.Sorting.FirstComparator

open TruthHarness.Sorting.EndGame

theorem runDirected_append {n : Nat} (front tail : List (Directed n)) (v : Wires n Bool) :
    runDirected (front ++ tail) v = runDirected tail (runDirected front v) := by
  induction front generalizing v with
  | nil => rfl
  | cons move rest ih => exact ih (move.apply v)

theorem normalizePrefix {n : Nat} (front fixed tail : Network n) (relabelling : WirePerm n)
    (same : (front.map ofComparator).map (rename relabelling) = fixed.map ofComparator)
    (sorts : Sorts bitLE (front ++ tail)) :
    ∃ next : Network n, next.length = tail.length ∧ Sorts bitLE (fixed ++ next) := by
  let renamed := (tail.map ofComparator).map (rename relabelling)
  obtain ⟨next, back, size, correct⟩ := standardize renamed
  refine ⟨next, by simpa [renamed] using size, ?_⟩
  apply sortsFromPermutation (fixed ++ next) (followedBy relabelling back)
  intro v
  let original := sorts (permute relabelling v)
  have relation := rename_run relabelling ((front ++ tail).map ofComparator) v
  rw [runDirected_standard] at relation
  simp only [List.map_append] at relation
  rw [same, runDirected_append, runDirected_standard, correct] at relation
  rw [runAppend]
  change Sorted bitLE (permute relabelling (permute back (run bitLE next (run bitLE fixed v))))
  exact relation ▸ original

theorem mapDistinct {n : Nat} (pairs : List (Fin n × Fin n))
    (sources : (pairs.map Prod.fst).Nodup) (targets : (pairs.map Prod.snd).Nodup) :
    ∃ p : WirePerm n, ∀ ab ∈ pairs, p.f ab.1 = ab.2 := by
  induction pairs with
  | nil => exact ⟨identity, fun _ h => (List.not_mem_nil h).elim⟩
  | cons pair tail ih =>
    simp only [List.map_cons, List.nodup_cons] at sources targets
    obtain ⟨p, old⟩ := ih sources.2 targets.2
    let patch := swap (p.f pair.1) pair.2
    refine ⟨followedBy p patch, ?_⟩
    intro ab member
    rcases List.mem_cons.mp member with rfl | inTail
    · simp [followedBy, patch, swap, swapMap]
    · have hb := old ab inTail
      have hsrc : ab.1 ≠ pair.1 := fun eq =>
        sources.1 (List.mem_map.mpr ⟨ab, inTail, eq⟩)
      have htar : ab.2 ≠ pair.2 := fun eq =>
        targets.1 (List.mem_map.mpr ⟨ab, inTail, eq⟩)
      have apart : p.f ab.1 ≠ p.f pair.1 := fun eq => hsrc (p.inj eq)
      have after : ab.2 ≠ p.f pair.1 := hb ▸ apart
      change patch.f (p.f ab.1) = ab.2
      simp [patch, swap, swapMap, after, hb, htar]

theorem renamedComparator {n : Nat} (p : WirePerm n) (a b : Comparator n)
    (lo : p.f a.low = b.low) (hi : p.f a.high = b.high) :
    rename p (ofComparator a) = ofComparator b := by
  cases b
  simp_all [ofComparator, rename]

end TruthHarness.Sorting.FirstComparator