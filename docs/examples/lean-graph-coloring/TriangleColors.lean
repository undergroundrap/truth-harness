namespace TruthHarness.Coloring

open TruthHarness.Rup
open TruthHarness.Sorting.Trace (pack)

private theorem three_of_four_hits_pair (a b c x y : Fin 4)
    (ab : a ≠ b) (ac : a ≠ c) (bc : b ≠ c) (xy : x ≠ y) :
    a = x ∨ a = y ∨ b = x ∨ b = y ∨ c = x ∨ c = y := by
  apply Classical.byContradiction
  intro missing
  have ab' : a.val ≠ b.val := fun h => ab (Fin.ext h)
  have ac' : a.val ≠ c.val := fun h => ac (Fin.ext h)
  have bc' : b.val ≠ c.val := fun h => bc (Fin.ext h)
  have xy' : x.val ≠ y.val := fun h => xy (Fin.ext h)
  have ax : a.val ≠ x.val := fun h => missing (Or.inl (Fin.ext h))
  have ay : a.val ≠ y.val := fun h => missing (Or.inr (Or.inl (Fin.ext h)))
  have bx : b.val ≠ x.val := fun h => missing (Or.inr (Or.inr (Or.inl (Fin.ext h))))
  have by' : b.val ≠ y.val := fun h => missing (Or.inr (Or.inr (Or.inr (Or.inl (Fin.ext h)))))
  have cx : c.val ≠ x.val := fun h => missing (Or.inr (Or.inr (Or.inr (Or.inr (Or.inl (Fin.ext h))))))
  have cy : c.val ≠ y.val := fun h => missing (Or.inr (Or.inr (Or.inr (Or.inr (Or.inr (Fin.ext h))))))
  have ha := a.isLt
  have hb := b.isLt
  have hc := c.isLt
  have hx := x.isLt
  have hy := y.isLt
  omega

def trianglePairRow {vertices : Nat} (u v w : Fin vertices) (x y : Fin 4) : Clause :=
  [(pack u.val x, true), (pack u.val y, true), (pack v.val x, true),
    (pack v.val y, true), (pack w.val x, true), (pack w.val y, true)]

theorem trianglePairRow_holds {vertices : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin 4} (proper : Proper edges color)
    {u v w : Fin vertices} (uv : Adjacent edges u v) (uw : Adjacent edges u w)
    (vw : Adjacent edges v w) (x y : Fin 4) (different : x ≠ y) :
    Clause.Holds (assignment color) (trianglePairRow u v w x y) := by
  rcases three_of_four_hits_pair (color u) (color v) (color w) x y
    (proper.distinct uv) (proper.distinct uw) (proper.distinct vw) different
    with h | h | h | h | h | h
  · exact ⟨(pack u.val x, true), by simp [trianglePairRow], (assignment_true color u x).mpr h⟩
  · exact ⟨(pack u.val y, true), by simp [trianglePairRow], (assignment_true color u y).mpr h⟩
  · exact ⟨(pack v.val x, true), by simp [trianglePairRow], (assignment_true color v x).mpr h⟩
  · exact ⟨(pack v.val y, true), by simp [trianglePairRow], (assignment_true color v y).mpr h⟩
  · exact ⟨(pack w.val x, true), by simp [trianglePairRow], (assignment_true color w x).mpr h⟩
  · exact ⟨(pack w.val y, true), by simp [trianglePairRow], (assignment_true color w y).mpr h⟩

abbrev Triangle (vertices : Nat) := Fin vertices × Fin vertices × Fin vertices

def RealTriangle {vertices : Nat} (edges : List (Edge vertices)) (t : Triangle vertices) : Prop :=
  Adjacent edges t.1 t.2.1 ∧ Adjacent edges t.1 t.2.2 ∧ Adjacent edges t.2.1 t.2.2

def triangleRows {vertices : Nat} (triangles : List (Triangle vertices)) : Formula :=
  triangles.flatMap fun t =>
    (List.finRange 4).flatMap fun x =>
      (List.finRange 4).flatMap fun y =>
        if x.val < y.val then [trianglePairRow t.1 t.2.1 t.2.2 x y] else []

theorem triangleRows_hold {vertices : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin 4} (proper : Proper edges color)
    {triangles : List (Triangle vertices)} (actual : ∀ t ∈ triangles, RealTriangle edges t) :
    Formula.Holds (assignment color) (triangleRows triangles) := by
  intro clause member
  obtain ⟨t, present, ht⟩ := List.mem_flatMap.mp member
  obtain ⟨x, _, hx⟩ := List.mem_flatMap.mp ht
  obtain ⟨y, _, hy⟩ := List.mem_flatMap.mp hx
  by_cases order : x.val < y.val
  · have eq : clause = trianglePairRow t.1 t.2.1 t.2.2 x y := by simpa [order] using hy
    obtain ⟨uv, uw, vw⟩ := actual t present
    rw [eq]
    exact trianglePairRow_holds proper uv uw vw x y (fun h => (Nat.ne_of_lt order) (congrArg Fin.val h))
  · simp [order] at hy

def triangleEncoding {vertices : Nat} (edges : List (Edge vertices)) (a b c : Fin vertices)
    (triangles : List (Triangle vertices)) : Formula :=
  normalizedEncoding edges a b c ++ triangleRows triangles

theorem triangleEncoding_satisfiable_iff {vertices : Nat} (edges : List (Edge vertices))
    (a b c : Fin vertices) (ab : Adjacent edges a b) (ac : Adjacent edges a c)
    (bc : Adjacent edges b c) (triangles : List (Triangle vertices))
    (actual : ∀ t ∈ triangles, RealTriangle edges t) :
    (∃ data : Nat → Bool, Formula.Holds data (triangleEncoding edges a b c triangles)) ↔ Colorable edges 4 := by
  constructor
  · rintro ⟨data, holds⟩
    exact (normalized_satisfiable_iff edges a b c ab ac bc).mp
      ⟨data, fun row member => holds row (List.mem_append_left _ member)⟩
  · intro existsColor
    obtain ⟨color, proper, a0, b1, c2⟩ := anchor_triangle ab ac bc existsColor
    refine ⟨assignment color, ?_⟩
    intro clause member
    rcases List.mem_append.mp member with normalized | triangle
    · rcases List.mem_append.mp normalized with beforeAnchor | anchor
      · rcases List.mem_append.mp beforeAnchor with graphRow | exclusiveRow
        · exact encoding_of_proper proper clause graphRow
        · exact exclusive_holds color clause exclusiveRow
      · simp [anchorRows] at anchor
        rcases anchor with rfl | rfl | rfl
        · exact ⟨(pack a.val (0 : Fin 4), true), by simp, (assignment_true color a 0).mpr a0⟩
        · exact ⟨(pack b.val (1 : Fin 4), true), by simp, (assignment_true color b 1).mpr b1⟩
        · exact ⟨(pack c.val (2 : Fin 4), true), by simp, (assignment_true color c 2).mpr c2⟩
    · exact triangleRows_hold proper actual clause triangle

end TruthHarness.Coloring
