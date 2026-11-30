namespace TruthHarness.Sorting.FirstComparator

open TruthHarness.Sorting.EndGame TruthHarness.Sorting.Normalization

inductive PairPattern where
  | disjoint | sharedLow | sharedHigh | chainUp | chainDown
  deriving DecidableEq

def label {n : Nat} (wide : 4 ≤ n) (i : Fin 4) : Fin n := ⟨i.val, Nat.lt_of_lt_of_le i.isLt wide⟩

theorem distinctLabels {n : Nat} {wide : 4 ≤ n} {a b : Fin 4} (different : a ≠ b) :
    label wide a ≠ label wide b := by
  intro same
  have indices : (label wide a).val = (label wide b).val := congrArg Fin.val same
  exact different (Fin.ext indices)

def labelled {n : Nat} (wide : 4 ≤ n) (lo hi : Fin 4) (order : lo < hi) : Comparator n :=
  ⟨label wide lo, label wide hi, order⟩

def pattern {n : Nat} (wide : 4 ≤ n) : PairPattern → Network n
  | .disjoint => [labelled wide 0 1 (by decide), labelled wide 2 3 (by decide)]
  | .sharedLow => [labelled wide 0 1 (by decide), labelled wide 0 2 (by decide)]
  | .sharedHigh => [labelled wide 0 2 (by decide), labelled wide 1 2 (by decide)]
  | .chainUp => [labelled wide 0 1 (by decide), labelled wide 1 2 (by decide)]
  | .chainDown => [labelled wide 1 2 (by decide), labelled wide 0 1 (by decide)]

theorem renamedPair {n : Nat} (p : WirePerm n) (a b first second : Comparator n)
    (alo : p.f a.low = first.low) (ahi : p.f a.high = first.high)
    (blo : p.f b.low = second.low) (bhi : p.f b.high = second.high) :
    (([a,b].map ofComparator).map (rename p)) = [first,second].map ofComparator := by
  simp [renamedComparator p a first alo ahi, renamedComparator p b second blo bhi]

theorem pairPattern {n : Nat} (wide : 4 ≤ n) (a b : Comparator n) (different : a ≠ b) :
    ∃ kind : PairPattern, ∃ p : WirePerm n,
      ([a,b].map ofComparator).map (rename p) = (pattern wide kind).map ofComparator := by
  have aDifferent := (ofComparator a).different
  have bDifferent := (ofComparator b).different
  change a.low ≠ a.high at aDifferent
  change b.low ≠ b.high at bDifferent
  have l01 := distinctLabels (wide := wide) (show (0 : Fin 4) ≠ 1 from by decide)
  have l02 := distinctLabels (wide := wide) (show (0 : Fin 4) ≠ 2 from by decide)
  have l03 := distinctLabels (wide := wide) (show (0 : Fin 4) ≠ 3 from by decide)
  have l12 := distinctLabels (wide := wide) (show (1 : Fin 4) ≠ 2 from by decide)
  have l13 := distinctLabels (wide := wide) (show (1 : Fin 4) ≠ 3 from by decide)
  have l23 := distinctLabels (wide := wide) (show (2 : Fin 4) ≠ 3 from by decide)
  by_cases ll : a.low = b.low
  · have endDifferent : a.high ≠ b.high := fun eq => different (equalOfWires ll eq)
    have other : a.low ≠ b.high := by rw [ll]; exact bDifferent
    let sites : List (Fin n × Fin n) := [(a.low, label wide 0), (a.high, label wide 1), (b.high, label wide 2)]
    obtain ⟨q, relabel⟩ := mapDistinct sites
      (by simp [sites, List.nodup_cons, aDifferent, endDifferent, other])
      (by simp [sites, List.nodup_cons, l01, l02, l12])
    have q0: q.f a.low = label wide 0 := relabel (a.low, label wide 0) (by simp [sites])
    have q1: q.f a.high = label wide 1 := relabel (a.high, label wide 1) (by simp [sites])
    have q2: q.f b.high = label wide 2 := relabel (b.high, label wide 2) (by simp [sites])
    have startB : q.f b.low = label wide 0 := by rwa [← ll]
    refine ⟨.sharedLow, q, ?_⟩
    apply renamedPair
    · exact q0
    · exact q1
    · exact startB
    · exact q2
  · by_cases hh : a.high = b.high
    · have other : b.low ≠ a.high := by rw [hh]; exact bDifferent
      let sites : List (Fin n × Fin n) := [(a.low, label wide 0), (b.low, label wide 1), (a.high, label wide 2)]
      obtain ⟨q, relabel⟩ := mapDistinct sites
        (by simp [sites, List.nodup_cons, aDifferent, ll, other])
        (by simp [sites, List.nodup_cons, l01, l02, l12])
      have q0: q.f a.low = label wide 0 := relabel (a.low, label wide 0) (by simp [sites])
      have q1: q.f b.low = label wide 1 := relabel (b.low, label wide 1) (by simp [sites])
      have q2: q.f a.high = label wide 2 := relabel (a.high, label wide 2) (by simp [sites])
      have endB : q.f b.high = label wide 2 := by rwa [← hh]
      refine ⟨.sharedHigh, q, ?_⟩
      apply renamedPair
      · exact q0
      · exact q2
      · exact q1
      · exact endB
    · by_cases hl : a.high = b.low
      · have inner : a.high ≠ b.high := by rw [hl]; exact bDifferent
        have outer : a.low ≠ b.high := by
          intro same
          have ordered : a.high < b.high := by simpa [hl] using b.ordered
          have impossible : a.low < b.high := Nat.lt_trans a.ordered ordered
          rw [same] at impossible
          exact Nat.lt_irrefl _ impossible
        let sites : List (Fin n × Fin n) := [(a.low, label wide 0), (a.high, label wide 1), (b.high, label wide 2)]
        obtain ⟨q, relabel⟩ := mapDistinct sites
          (by simp [sites, List.nodup_cons, aDifferent, inner, outer])
          (by simp [sites, List.nodup_cons, l01, l02, l12])
        have q0: q.f a.low = label wide 0 := relabel (a.low, label wide 0) (by simp [sites])
        have q1: q.f a.high = label wide 1 := relabel (a.high, label wide 1) (by simp [sites])
        have q2: q.f b.high = label wide 2 := relabel (b.high, label wide 2) (by simp [sites])
        have startB : q.f b.low = label wide 1 := by rwa [← hl]
        refine ⟨.chainUp, q, ?_⟩
        apply renamedPair
        · exact q0
        · exact q1
        · exact startB
        · exact q2
      · by_cases lh : a.low = b.high
        · have inner : b.low ≠ a.low := by rw [lh]; exact bDifferent
          have outer : b.low ≠ a.high := by
            intro same
            have ordered : b.low < a.low := by simpa [lh] using b.ordered
            have impossible : b.low < a.high := Nat.lt_trans ordered a.ordered
            rw [same] at impossible
            exact Nat.lt_irrefl _ impossible
          let sites : List (Fin n × Fin n) := [(b.low, label wide 0), (a.low, label wide 1), (a.high, label wide 2)]
          obtain ⟨q, relabel⟩ := mapDistinct sites
            (by simp [sites, List.nodup_cons, aDifferent, inner, outer])
            (by simp [sites, List.nodup_cons, l01, l02, l12])
          have q0: q.f b.low = label wide 0 := relabel (b.low, label wide 0) (by simp [sites])
          have q1: q.f a.low = label wide 1 := relabel (a.low, label wide 1) (by simp [sites])
          have q2: q.f a.high = label wide 2 := relabel (a.high, label wide 2) (by simp [sites])
          have endB : q.f b.high = label wide 1 := by rwa [← lh]
          refine ⟨.chainDown, q, ?_⟩
          apply renamedPair
          · exact q1
          · exact q2
          · exact q0
          · exact endB
        · let sites : List (Fin n × Fin n) := [(a.low, label wide 0), (a.high, label wide 1), (b.low, label wide 2), (b.high, label wide 3)]
          obtain ⟨q, relabel⟩ := mapDistinct sites
            (by simp [sites, List.nodup_cons, aDifferent, bDifferent, ll, hh, hl, lh])
            (by simp [sites, List.nodup_cons, l01, l02, l03, l12, l13, l23])
          have q0: q.f a.low = label wide 0 := relabel (a.low, label wide 0) (by simp [sites])
          have q1: q.f a.high = label wide 1 := relabel (a.high, label wide 1) (by simp [sites])
          have q2: q.f b.low = label wide 2 := relabel (b.low, label wide 2) (by simp [sites])
          have q3: q.f b.high = label wide 3 := relabel (b.high, label wide 3) (by simp [sites])

          refine ⟨.disjoint, q, ?_⟩
          apply renamedPair
          · exact q0
          · exact q1
          · exact q2
          · exact q3

theorem untouchedFirstThree {n : Nat} (wide : 4 ≤ n) (c : Comparator n) :
    ∃ i : Fin n, i.val < 3 ∧ i ≠ c.low ∧ i ≠ c.high := by
  apply Classical.byContradiction
  intro no
  have endpoints (i : Fin 4) (early : i.val < 3) : label wide i = c.low ∨ label wide i = c.high := by
    by_cases l : label wide i = c.low
    · exact Or.inl l
    · by_cases h : label wide i = c.high
      · exact Or.inr h
      · exact False.elim (no ⟨label wide i, early, l, h⟩)
  have first : 0 = c.low.val ∨ 0 = c.high.val :=
    (endpoints 0 (by decide)).imp (congrArg (fun i : Fin n => i.val)) (congrArg (fun i : Fin n => i.val))
  have second : 1 = c.low.val ∨ 1 = c.high.val :=
    (endpoints 1 (by decide)).imp (congrArg (fun i : Fin n => i.val)) (congrArg (fun i : Fin n => i.val))
  have third : 2 = c.low.val ∨ 2 = c.high.val :=
    (endpoints 2 (by decide)).imp (congrArg (fun i : Fin n => i.val)) (congrArg (fun i : Fin n => i.val))
  rcases first with h₀ | h₀ <;> rcases second with h₁ | h₁ <;> rcases third with h₂ | h₂ <;> omega

theorem singletonFails {n : Nat} (wide : 4 ≤ n) (c : Comparator n) : ¬Sorts bitLE [c] := by
  obtain ⟨i, before, lo, hi⟩ := untouchedFirstThree wide c
  let after := label wide 3
  have ordered : i < after := before
  have distinct : after ≠ i := fun same => by rw [same] at ordered; exact Nat.lt_irrefl _ ordered
  let input : Wires n Bool := fun j => decide (j = i)
  have bit : input c.low = false := decide_eq_false (Ne.symm lo)
  have fix : c.apply bitLE input = input := by
    funext j
    have pair : bitLE (input c.low) (input c.high) := Or.inl bit
    simp [Comparator.apply, pair]
  intro sorts
  have outside := sorts input
  change Sorted bitLE (c.apply bitLE input) at outside
  rw [fix] at outside
  have pair := outside i after (Fin.le_of_lt ordered)
  simp [input, bitLE, distinct] at pair

theorem normalFirstTwo {n : Nat} (wide : 4 ≤ n) (net : Network n) (slots : Nat)
    (size : net.length ≤ slots + 2) (sorts : Sorts Nat.le net) :
    ∃ shape : PairPattern, ∃ tail : Network n, tail.length ≤ slots ∧ Sorts Nat.le (pattern wide shape ++ tail) := by
  obtain ⟨short, normal⟩ := normalize [] net (slots + 2) size (sorts_nat_sorts_bits sorts)
  have sorter : Sorts bitLE short := normal.sorts
  cases short with
  | nil => exact False.elim (emptyNetworkFails (labelled wide 0 1 (by decide)) sorter)
  | cons a rest =>
    cases rest with
    | nil => exact False.elim (singletonFails wide a sorter)
    | cons b tail =>
      have different : a ≠ b := by
        intro same
        subst b
        exact normal.duplicateFree [] tail a rfl
      obtain ⟨shape, p, w⟩ := pairPattern wide a b different
      obtain ⟨result, size, proof⟩ := normalizePrefix [a,b] (pattern wide shape) tail p w sorter
      have bound := normal.length
      simp only [List.length_cons] at bound
      exact ⟨shape, result, by omega, zero_one (le := Nat.le) Nat.le_trans Nat.le_total proof⟩

theorem excludeFirstTwo {n : Nat} (wide : 4 ≤ n) (slots : Nat)
    (cases : ∀ shape : PairPattern, ∀ tail : Network n, tail.length ≤ slots →
      ¬Sorts Nat.le (pattern wide shape ++ tail)) :
    ∀ net : Network n, net.length ≤ slots + 2 → ¬Sorts Nat.le net := by
  intro net bound sorts
  obtain ⟨shape, tail, size, sorted⟩ := normalFirstTwo wide net slots bound sorts
  exact cases shape tail size sorted

end TruthHarness.Sorting.FirstComparator