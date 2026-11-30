namespace TruthHarness.Coloring

open TruthHarness.Rup
open TruthHarness.Sorting.Trace (pack)

def Adjacent {vertices : Nat} (edges : List (Edge vertices))
    (u v : Fin vertices) : Prop :=
  (u, v) ∈ edges ∨ (v, u) ∈ edges

theorem Proper.distinct {vertices colors : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin colors} (proper : Proper edges color)
    {u v : Fin vertices} (adjacent : Adjacent edges u v) : color u ≠ color v := by
  rintro same
  rcases adjacent with present | present
  · exact proper (u, v) present same
  · exact proper (v, u) present same.symm

def swapColor {colors : Nat} (a b c : Fin colors) : Fin colors :=
  if c = a then b else if c = b then a else c

theorem swap_left {colors : Nat} (a b : Fin colors) : swapColor a b a = b := by
  simp [swapColor]

theorem swap_right {colors : Nat} (a b : Fin colors) : swapColor a b b = a := by
  by_cases same : b = a
  · simp [swapColor, same]
  · simp [swapColor, same]

theorem swap_other {colors : Nat} {a b c : Fin colors} (ha : c ≠ a) (hb : c ≠ b) :
    swapColor a b c = c := by
  simp [swapColor, ha, hb]

theorem swap_twice {colors : Nat} (a b c : Fin colors) :
    swapColor a b (swapColor a b c) = c := by
  by_cases ha : c = a
  · subst c
    rw [swap_left, swap_right]
  · by_cases hb : c = b
    · subst c
      rw [swap_right, swap_left]
    · rw [swap_other ha hb, swap_other ha hb]

theorem Proper.swap {vertices colors : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin colors} (proper : Proper edges color) (a b : Fin colors) :
    Proper edges (fun v => swapColor a b (color v)) := by
  intro edge present same
  have twice := congrArg (swapColor a b) same
  exact proper edge present (by simpa only [swap_twice] using twice)

theorem anchor_triangle {vertices : Nat} {edges : List (Edge vertices)}
    {a b c : Fin vertices} (ab : Adjacent edges a b) (ac : Adjacent edges a c)
    (bc : Adjacent edges b c) (colorable : Colorable edges 4) :
    ∃ color : Fin vertices → Fin 4, Proper edges color ∧ color a = 0 ∧ color b = 1 ∧ color c = 2 := by
  obtain ⟨color, proper⟩ := colorable
  let first (v : Fin vertices) := swapColor (color a) 0 (color v)
  have pfirst : Proper edges first := proper.swap _ _
  have a0 : first a = 0 := swap_left _ _
  have b0 : first b ≠ 0 := by
    rw [← a0]
    exact (pfirst.distinct ab).symm
  let second (v : Fin vertices) := swapColor (first b) 1 (first v)
  have psecond : Proper edges second := pfirst.swap _ _
  have aa0 : second a = 0 := by
    change swapColor (first b) 1 (first a) = 0
    rw [a0]
    exact swap_other b0.symm (by decide)
  have b1 : second b = 1 := swap_left _ _
  have c0 : second c ≠ 0 := by
    rw [← aa0]
    exact (psecond.distinct ac).symm
  have c1 : second c ≠ 1 := by
    rw [← b1]
    exact (psecond.distinct bc).symm
  let third (v : Fin vertices) := swapColor (second c) 2 (second v)
  refine ⟨third, psecond.swap _ _, ?_, ?_, swap_left _ _⟩
  · change swapColor (second c) 2 (second a) = 0
    rw [aa0]
    exact swap_other c0.symm (by decide)
  · change swapColor (second c) 2 (second b) = 1
    rw [b1]
    exact swap_other c1.symm (by decide)

def incompatiblePair {vertices colors : Nat} (v : Fin vertices) (a b : Fin colors) : Clause :=
  [(pack v.val a, false), (pack v.val b, false)]

def exclusiveRows (vertices colors : Nat) : Formula :=
  (List.finRange vertices).flatMap fun v =>
    (List.finRange colors).flatMap fun a =>
      (List.finRange colors).flatMap fun b =>
        if a.val < b.val then [incompatiblePair v a b] else []

theorem exclusive_holds {vertices colors : Nat} (color : Fin vertices → Fin colors) :
    Formula.Holds (assignment color) (exclusiveRows vertices colors) := by
  intro clause member
  obtain ⟨v, _, hv⟩ := List.mem_flatMap.mp member
  obtain ⟨a, _, ha⟩ := List.mem_flatMap.mp hv
  obtain ⟨b, _, hb⟩ := List.mem_flatMap.mp ha
  by_cases order : a.val < b.val
  · have eq : clause = incompatiblePair v a b := by simpa [order] using hb
    subst clause
    by_cases same : color v = a
    · have other : color v ≠ b := fun h => (Nat.ne_of_lt order) (congrArg Fin.val (same.symm.trans h))
      exact ⟨(pack v.val b, false), by simp [incompatiblePair], assignment_false color v b other⟩
    · exact ⟨(pack v.val a, false), by simp [incompatiblePair], assignment_false color v a same⟩
  · simp [order] at hb

def anchorRows {vertices : Nat} (a b c : Fin vertices) : Formula :=
  [[(pack a.val (0 : Fin 4), true)], [(pack b.val (1 : Fin 4), true)], [(pack c.val (2 : Fin 4), true)]]

def normalizedEncoding {vertices : Nat} (edges : List (Edge vertices)) (a b c : Fin vertices) : Formula :=
  (encoding edges 4 ++ exclusiveRows vertices 4) ++ anchorRows a b c

theorem normalized_satisfiable_iff {vertices : Nat} (edges : List (Edge vertices))
    (a b c : Fin vertices) (ab : Adjacent edges a b) (ac : Adjacent edges a c)
    (bc : Adjacent edges b c) :
    (∃ data : Nat → Bool, Formula.Holds data (normalizedEncoding edges a b c)) ↔ Colorable edges 4 := by
  constructor
  · rintro ⟨data, holds⟩
    apply colorable_of_encoding (a := data)
    intro clause member
    exact holds clause (List.mem_append_left _ (List.mem_append_left _ member))
  · intro known
    obtain ⟨color, proper, a0, b1, c2⟩ := anchor_triangle ab ac bc known
    refine ⟨assignment color, ?_⟩
    intro clause member
    rcases List.mem_append.mp member with beforeAnchors | suffix
    · rcases List.mem_append.mp beforeAnchors with graphRow | exclusiveRow
      · exact encoding_of_proper proper clause graphRow
      · exact exclusive_holds color clause exclusiveRow
    · simp [anchorRows] at suffix
      rcases suffix with rfl | rfl | rfl
      · exact ⟨(pack a.val (0 : Fin 4), true), by simp, (assignment_true color a 0).mpr a0⟩
      · exact ⟨(pack b.val (1 : Fin 4), true), by simp, (assignment_true color b 1).mpr b1⟩
      · exact ⟨(pack c.val (2 : Fin 4), true), by simp, (assignment_true color c 2).mpr c2⟩

end TruthHarness.Coloring
