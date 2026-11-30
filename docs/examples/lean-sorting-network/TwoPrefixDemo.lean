namespace TruthHarness.Sorting.FirstComparator

open TruthHarness.Sorting.Compact

def suffixes (n : Nat) : Nat → List (Network n)
  | 0 => [[]]
  | k + 1 => (actions n).flatMap (fun move => (suffixes n k).map (fun rest => move.toList ++ rest))

theorem allShortTails {n : Nat} (tail : Network n) (slots : Nat) (size : tail.length ≤ slots) :
    tail ∈ suffixes n slots := by
  induction slots generalizing tail with
  | zero =>
    cases tail with
    | nil => simp [suffixes]
    | cons cmp rest => simp at size
  | succ k ih =>
    simp only [suffixes, List.mem_flatMap, List.mem_map]
    cases tail with
    | nil =>
      exact ⟨none, action_mem none, [], ih [] (Nat.zero_le k), rfl⟩
    | cons cmp rest =>
      exact ⟨some cmp, action_mem (some cmp), rest, ih rest (Nat.le_of_succ_le_succ size), rfl⟩

def passesSamples {n : Nat} (net : Network n) (tests : List Nat) : Bool :=
  passingState n (tests.map (runWords net))

theorem passingFromSorter {n : Nat} (net : Network n) (tests : List Nat)
    (sorter : Sorts Nat.le net) : passesSamples net tests = true := by
  rw [passesSamples, passingState, List.all_eq_true]
  intro result hm
  obtain ⟨input, _, rfl⟩ := List.mem_map.mp hm
  apply passingWord_of_sorted
  rw [runWords_correct]
  exact sorts_nat_sorts_bits sorter (word input)

def deniesCompleting {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) : Bool :=
  (suffixes n slots).all (fun tail => !passesSamples (pre ++ tail) tests)

theorem deniedTail {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat)
    (proof : deniesCompleting pre slots tests = true) (tail : Network n) (length : tail.length ≤ slots) :
    ¬Sorts Nat.le (pre ++ tail) := by
  intro sorter
  have member := allShortTails tail slots length
  have cannot := List.all_eq_true.mp proof tail member
  have can := passingFromSorter (pre ++ tail) tests sorter
  simp [can] at cannot

end TruthHarness.Sorting.FirstComparator