namespace TruthHarness.Sorting.Normalization

open TruthHarness.Sorting.EndGame

structure Disjoint {n : Nat} (a b : Comparator n) : Prop where
  lowLow : a.low ≠ b.low
  lowHigh : a.low ≠ b.high
  highLow : a.high ≠ b.low
  highHigh : a.high ≠ b.high

def priority {n : Nat} (c : Comparator n) : Nat := c.low.val * n + c.high.val

def disorder {n : Nat} : Network n → Nat
  | [] => 0
  | c :: rest => rest.countP (fun other => decide (priority other < priority c)) + disorder rest

theorem applyCongr {n : Nat} (c : Comparator n) (i : Fin n) {v w : Wires n Bool}
    (hl : v c.low = w c.low) (hh : v c.high = w c.high) (here : v i = w i) :
    c.apply bitLE v i = c.apply bitLE w i := by
  simp only [Comparator.apply, hl, hh, here]

theorem commute {n : Nat} {a b : Comparator n} (separate : Disjoint a b) (v : Wires n Bool) :
    b.apply bitLE (a.apply bitLE v) = a.apply bitLE (b.apply bitLE v) := by
  funext i
  by_cases al : i = a.low
  · subst i
    rw [applyElsewhere b _ separate.lowLow separate.lowHigh]
    rw [applyLow, applyLow, applyElsewhere b _ separate.lowLow separate.lowHigh,
      applyElsewhere b _ separate.highLow separate.highHigh]
  · by_cases ah : i = a.high
    · subst i
      rw [applyElsewhere b _ separate.highLow separate.highHigh]
      rw [applyHigh, applyHigh, applyElsewhere b _ separate.lowLow separate.lowHigh,
        applyElsewhere b _ separate.highLow separate.highHigh]
    · rw [applyElsewhere a _ al ah]
      apply applyCongr b i
      · exact applyElsewhere a v (Ne.symm separate.lowLow) (Ne.symm separate.highLow)
      · exact applyElsewhere a v (Ne.symm separate.lowHigh) (Ne.symm separate.highHigh)
      · exact applyElsewhere a v al ah

theorem twice {n : Nat} (c : Comparator n) (v : Wires n Bool) :
    c.apply bitLE (c.apply bitLE v) = c.apply bitLE v := by
  have h : bitLE (c.apply bitLE v c.low) (c.apply bitLE v c.high) := by
    rw [applyLow, applyHigh]
    cases a : v c.low <;> cases b : v c.high <;> simp [bitLE]
  funext i
  change (if bitLE (c.apply bitLE v c.low) (c.apply bitLE v c.high) then c.apply bitLE v i
    else if i = c.low then c.apply bitLE v c.high
    else if i = c.high then c.apply bitLE v c.low else c.apply bitLE v i) = _
  simp [h]

theorem adjacentSwapDisorder {n : Nat} (pre rest : Network n) (a b : Comparator n)
    (order : priority b < priority a) :
    disorder (pre ++ a :: b :: rest) = disorder (pre ++ b :: a :: rest) + 1 := by
  have notReversed : ¬ priority a < priority b := by omega
  induction pre with
  | nil =>
    simp only [List.nil_append, disorder, List.countP_cons, decide_eq_true_eq, order, notReversed,
      ↓reduceIte]
    omega
  | cons c p ih =>
    simp only [List.cons_append, disorder, List.countP_append, List.countP_cons, ih]
    omega

theorem minNat (p : Nat → Prop) (m : Nat) (hm : p m) :
    ∃ k, p k ∧ ∀ j, p j → k ≤ j := by
  by_cases smaller : ∃ j, j < m ∧ p j
  · obtain ⟨j, hj, hp⟩ := smaller
    exact minNat p j hp
  · exact ⟨m, hm, fun j hj => Nat.le_of_not_gt (fun he => smaller ⟨j, he, hj⟩)⟩
termination_by m

theorem sortsRemoveDuplicate {n : Nat} (pre suffix : Network n) (c : Comparator n)
    (s : Sorts bitLE (pre ++ c :: c :: suffix)) :
    Sorts bitLE (pre ++ c :: suffix) := by
  intro v
  have hs := s v
  rw [runAppend, run, run, twice] at hs
  rw [runAppend, run]
  exact hs

theorem sortsCommute {n : Nat} (pre suffix : Network n) (a b : Comparator n)
    (h : Disjoint a b) (s : Sorts bitLE (pre ++ a :: b :: suffix)) :
    Sorts bitLE (pre ++ b :: a :: suffix) := by
  intro v
  have hs := s v
  rw [runAppend, run, run, commute h] at hs
  rw [runAppend, run, run]
  exact hs

structure Canonical {n : Nat} (fixed tail : Network n) (slots : Nat) : Prop where
  length : tail.length ≤ slots
  sorts : Sorts bitLE (fixed ++ tail)
  duplicateFree : ∀ pre rest c, tail ≠ pre ++ c :: c :: rest
  orderedDisjoint : ∀ pre rest a b, tail = pre ++ a :: b :: rest →
    Disjoint a b → priority a ≤ priority b
  adjacentLast : ∀ pre c, tail = pre ++ [c] → c.low.val + 1 = c.high.val

theorem normalize {n : Nat} (fixed original : Network n) (slots : Nat)
    (budget : original.length ≤ slots) (good : Sorts bitLE (fixed ++ original)) :
    ∃ tail, Canonical fixed tail slots := by
  let feasible len := ∃ tail : Network n, tail.length = len ∧ Sorts bitLE (fixed ++ tail)
  obtain ⟨short, ⟨first, firstSize, firstSorts⟩, shortest⟩ :=
    minNat feasible original.length ⟨original, rfl, good⟩
  let candidate cost := ∃ tail : Network n, tail.length = short ∧ disorder tail = cost ∧
    Sorts bitLE (fixed ++ tail)
  obtain ⟨cost, ⟨tail, length, count, sorts⟩, best⟩ :=
    minNat candidate (disorder first) ⟨first, firstSize, rfl, firstSorts⟩
  have bound := shortest original.length ⟨original, rfl, good⟩
  refine ⟨tail, ⟨by omega, sorts, ?_, ?_, ?_⟩⟩
  · intro pre rest c equality
    subst tail
    have s : Sorts bitLE ((fixed ++ pre) ++ c :: c :: rest) := by simpa [List.append_assoc] using sorts
    have shortSorts : Sorts bitLE (fixed ++ (pre ++ c :: rest)) := by
      simpa [List.append_assoc] using sortsRemoveDuplicate (fixed ++ pre) rest c s
    have le := shortest _ ⟨pre ++ c :: rest, rfl, shortSorts⟩
    simp only [List.length_append, List.length_cons] at length le
    omega
  · intro pre rest a b equality disjoint
    subst tail
    apply Nat.le_of_not_gt
    intro reversed
    have s : Sorts bitLE ((fixed ++ pre) ++ a :: b :: rest) := by simpa [List.append_assoc] using sorts
    have swapped : Sorts bitLE (fixed ++ (pre ++ b :: a :: rest)) := by
      simpa [List.append_assoc] using sortsCommute (fixed ++ pre) rest a b disjoint s
    have sameSize : (pre ++ b :: a :: rest).length = short := by simpa only [List.length_append, List.length_cons] using length
    have le := best _ ⟨pre ++ b :: a :: rest, sameSize, rfl, swapped⟩
    rw [← count, adjacentSwapDisorder pre rest a b reversed] at le
    omega
  · intro pre c equality
    subst tail
    have ordered : c.low.val < c.high.val := c.ordered
    apply Classical.byContradiction
    intro notAdjacent
    have gap : c.low.val + 1 < c.high.val := by omega
    have s : Sorts bitLE ((fixed ++ pre) ++ [c]) := by simpa [List.append_assoc] using sorts
    have le := shortest _ ⟨pre, rfl, removeFinalNonadjacent _ c gap s⟩
    simp only [List.length_append, List.length_cons, List.length_nil] at length
    omega

theorem nextPair {n : Nat} (tail : Network n) (i : Nat) (a b : Comparator n)
    (one : tail[i]? = some a) (two : tail[i + 1]? = some b) :
    ∃ before after, tail = before ++ a :: b :: after := by
  induction i generalizing tail with
  | zero =>
    cases tail with
    | nil => simp at one
    | cons x rest =>
      cases rest with
      | nil => simp at two
      | cons y rest =>
        have first : x = a := Option.some.inj one
        have second : y = b := Option.some.inj two
        subst x
        subst y
        exact ⟨[], rest, rfl⟩
  | succ i ih =>
    cases tail with
    | nil => simp at one
    | cons x rest =>
      obtain ⟨before, after, eq⟩ := ih rest one two
      exact ⟨x :: before, after, congrArg (x :: ·) eq⟩

theorem lastOfPadded {n : Nat} (tail : Network n) (i : Nat) (a : Comparator n)
    (one : tail[i]? = some a) (two : tail[i + 1]? = none) :
    ∃ before, tail = before ++ [a] := by
  induction i generalizing tail with
  | zero =>
    cases tail with
    | nil => simp at one
    | cons x rest =>
      have e : x = a := Option.some.inj one
      cases rest with
      | nil => subst x; exact ⟨[], rfl⟩
      | cons y ys => simp at two
  | succ i ih =>
    cases tail with
    | nil => simp at one
    | cons x rest =>
      obtain ⟨before, eq⟩ := ih rest one two
      exact ⟨x :: before, congrArg (x :: ·) eq⟩

theorem equalOfWires {n : Nat} {a b : Comparator n}
    (low : a.low = b.low) (high : a.high = b.high) : a = b := by
  cases a
  cases b
  simp_all

end TruthHarness.Sorting.Normalization