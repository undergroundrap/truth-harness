namespace TruthHarness.Sorting.FirstComparator

def reflectComparator {n : Nat} (c : Comparator n) : Comparator n :=
  ⟨c.high.rev, c.low.rev, Fin.rev_lt_rev.mpr c.ordered⟩

def reflectState {n : Nat} (v : Wires n Bool) : Wires n Bool :=
  fun i => !(v i.rev)

theorem rev_endpoint {n : Nat} (i j : Fin n) : i = j.rev ↔ i.rev = j := by
  constructor
  · intro h
    rw [h, Fin.rev_rev]
  · intro h
    rw [← h, Fin.rev_rev]

theorem neg_order (a b : Bool) : bitLE (!b) (!a) ↔ bitLE a b := by
  cases a <;> cases b <;> decide

theorem reflect_apply {n : Nat} (c : Comparator n) (v : Wires n Bool) :
    reflectState (c.apply bitLE v) = (reflectComparator c).apply bitLE (reflectState v) := by
  funext i
  simp only [reflectState, Comparator.apply, reflectComparator, Fin.rev_rev, neg_order, rev_endpoint]
  by_cases order : bitLE (v c.low) (v c.high)
  · simp [order]
  · have distinct : c.low ≠ c.high := (ofComparator c).different
    by_cases lo : i.rev = c.low
    · simp [order, lo, distinct]
    · by_cases hi : i.rev = c.high
      · simp [order, hi, Ne.symm distinct]
      · simp [order, lo, hi]

theorem reflect_run {n : Nat} (net : Network n) (v : Wires n Bool) :
    reflectState (run bitLE net v) = run bitLE (net.map reflectComparator) (reflectState v) := by
  induction net generalizing v with
  | nil => rfl
  | cons c rest ih =>
    simp only [run, List.map_cons]
    rw [ih, reflect_apply]

theorem reflect_involutive {n : Nat} (v : Wires n Bool) : reflectState (reflectState v) = v := by
  funext i
  simp [reflectState]

theorem reflect_sorted {n : Nat} {v : Wires n Bool} (sorted : Sorted bitLE v) :
    Sorted bitLE (reflectState v) := by
  intro i j order
  unfold reflectState
  exact (neg_order _ _).mpr (sorted j.rev i.rev (Fin.rev_le_rev.mpr order))

theorem reflect_sorter {n : Nat} {net : Network n} (h : Sorts bitLE net) :
    Sorts bitLE (net.map reflectComparator) := by
  intro v
  have proof := reflect_sorted (h (reflectState v))
  rw [reflect_run, reflect_involutive] at proof
  exact proof

end TruthHarness.Sorting.FirstComparator
