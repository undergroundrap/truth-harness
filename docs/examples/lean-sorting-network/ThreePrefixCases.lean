namespace TruthHarness.Sorting.FirstComparator

theorem reflectedDistinct {n : Nat} (wide : 4 ≤ n) {a b : Fin 4} (different : a ≠ b) :
    (label wide a).rev ≠ (label wide b).rev := by
  intro equal
  exact distinctLabels different (by simpa using congrArg Fin.rev equal)

theorem renameReflectedTriple {n : Nat} (wide : 4 ≤ n) (a b c : Fin 4)
    (ab : a ≠ b) (ac : a ≠ c) (bc : b ≠ c) :
    ∃ p : WirePerm n, p.f (label wide a).rev = label wide 0 ∧
      p.f (label wide b).rev = label wide 1 ∧ p.f (label wide c).rev = label wide 2 := by
  let sites : List (Fin n × Fin n) :=
    [((label wide a).rev, label wide 0), ((label wide b).rev, label wide 1), ((label wide c).rev, label wide 2)]
  have ab' := reflectedDistinct wide ab
  have ac' := reflectedDistinct wide ac
  have bc' := reflectedDistinct wide bc
  have h01 := distinctLabels (wide := wide) (show (0 : Fin 4) ≠ 1 from by decide)
  have h02 := distinctLabels (wide := wide) (show (0 : Fin 4) ≠ 2 from by decide)
  have h12 := distinctLabels (wide := wide) (show (1 : Fin 4) ≠ 2 from by decide)
  obtain ⟨p, moves⟩ := mapDistinct sites
    (by simp [sites, List.nodup_cons, ab', ac', bc'])
    (by simp [sites, List.nodup_cons, h01, h02, h12])
  exact ⟨p, moves ((label wide a).rev, label wide 0) (by simp [sites]),
    moves ((label wide b).rev, label wide 1) (by simp [sites]),
    moves ((label wide c).rev, label wide 2) (by simp [sites])⟩

theorem reflectedHighRename {n : Nat} (wide : 4 ≤ n) :
    ∃ p : WirePerm n, (((pattern wide .sharedHigh).map reflectComparator).map ofComparator).map (rename p) =
      (pattern wide .sharedLow).map ofComparator := by
  obtain ⟨p, a, b, c⟩ := renameReflectedTriple wide 2 0 1 (by decide) (by decide) (by decide)
  exact ⟨p, renamedPair p _ _ _ _ a b a c⟩

theorem reflectedDownRename {n : Nat} (wide : 4 ≤ n) :
    ∃ p : WirePerm n, (((pattern wide .chainDown).map reflectComparator).map ofComparator).map (rename p) =
      (pattern wide .chainUp).map ofComparator := by
  obtain ⟨p, a, b, c⟩ := renameReflectedTriple wide 2 1 0 (by decide) (by decide) (by decide)
  exact ⟨p, renamedPair p _ _ _ _ a b b c⟩

theorem reflectTo {n : Nat} (wide : 4 ≤ n) (source target : PairPattern) (tail : Network n)
    (matched : ∃ p : WirePerm n, (((pattern wide source).map reflectComparator).map ofComparator).map (rename p) =
      (pattern wide target).map ofComparator)
    (sorts : Sorts Nat.le (pattern wide source ++ tail)) :
    ∃ normal : Network n, normal.length = tail.length ∧ Sorts Nat.le (pattern wide target ++ normal) := by
  obtain ⟨p, align⟩ := matched
  have reflected := reflect_sorter (sorts_nat_sorts_bits sorts)
  rw [List.map_append] at reflected
  obtain ⟨normal, len, sorted⟩ := normalizePrefix _ _ _ p align reflected
  simp only [List.length_map] at len
  exact ⟨normal, len, zero_one (le := Nat.le) Nat.le_trans Nat.le_total sorted⟩

theorem excludeThreePrefixes {n : Nat} (wide : 4 ≤ n) (slots : Nat)
    (disjoint : ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pattern wide .disjoint ++ tail))
    (low : ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pattern wide .sharedLow ++ tail))
    (up : ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pattern wide .chainUp ++ tail)) :
    ∀ net : Network n, net.length ≤ slots + 2 → ¬Sorts Nat.le net := by
  apply excludeFirstTwo wide slots
  intro shape tail len sorted
  cases shape with
  | disjoint => exact disjoint tail len sorted
  | sharedLow => exact low tail len sorted
  | sharedHigh =>
    obtain ⟨normal, size, h⟩ := reflectTo wide .sharedHigh .sharedLow tail (reflectedHighRename wide) sorted
    exact low normal (size ▸ len) h
  | chainUp => exact up tail len sorted
  | chainDown =>
    obtain ⟨normal, size, h⟩ := reflectTo wide .chainDown .chainUp tail (reflectedDownRename wide) sorted
    exact up normal (size ▸ len) h

end TruthHarness.Sorting.FirstComparator
