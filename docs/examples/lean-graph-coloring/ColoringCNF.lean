namespace TruthHarness.Coloring

open TruthHarness.Rup
open TruthHarness.Sorting.Trace (pack pack_injective)

abbrev Edge (vertices : Nat) := Fin vertices × Fin vertices

def Proper {vertices colors : Nat} (edges : List (Edge vertices))
    (color : Fin vertices → Fin colors) : Prop :=
  ∀ edge ∈ edges, color edge.1 ≠ color edge.2

def Colorable {vertices : Nat} (edges : List (Edge vertices)) (colors : Nat) : Prop :=
  ∃ color : Fin vertices → Fin colors, Proper edges color

def vertexClause {vertices : Nat} (colors : Nat) (v : Fin vertices) : Clause :=
  (List.finRange colors).map fun c => (pack v.val c, true)

def edgeClause {vertices colors : Nat} (edge : Edge vertices) (c : Fin colors) : Clause :=
  [(pack edge.1.val c, false), (pack edge.2.val c, false)]

def encoding {vertices : Nat} (edges : List (Edge vertices)) (colors : Nat) : Formula :=
  ((List.finRange vertices).map (vertexClause colors)) ++
    edges.flatMap fun edge => (List.finRange colors).map (edgeClause edge)

noncomputable def assignment {vertices colors : Nat}
    (color : Fin vertices → Fin colors) (id : Nat) : Bool := by
  classical
  exact decide (∃ v, pack v.val (color v) = id)

theorem assignment_true {vertices colors : Nat} (color : Fin vertices → Fin colors)
    (v : Fin vertices) (c : Fin colors) :
    assignment color (pack v.val c) = true ↔ color v = c := by
  classical
  simp only [assignment, decide_eq_true_eq]
  constructor
  · rintro ⟨w, hw⟩
    obtain ⟨sameVertex, sameColor⟩ := pack_injective hw
    have : w = v := Fin.ext sameVertex
    subst w
    exact sameColor
  · intro h
    exact ⟨v, by rw [h]⟩

theorem assignment_false {vertices colors : Nat} (color : Fin vertices → Fin colors)
    (v : Fin vertices) (c : Fin colors) (h : color v ≠ c) :
    assignment color (pack v.val c) = false := by
  cases assigned : assignment color (pack v.val c)
  · rfl
  · exact False.elim (h ((assignment_true color v c).mp assigned))

theorem encoding_of_proper {vertices colors : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin colors} (proper : Proper edges color) :
    Formula.Holds (assignment color) (encoding edges colors) := by
  intro clause member
  rcases List.mem_append.mp member with vertexMember | edgeMember
  · obtain ⟨v, _, rfl⟩ := List.mem_map.mp vertexMember
    exact ⟨(pack v.val (color v), true),
      List.mem_map_of_mem (List.mem_finRange (color v)), (assignment_true color v (color v)).mpr rfl⟩
  · obtain ⟨edge, present, edgeMember⟩ := List.mem_flatMap.mp edgeMember
    obtain ⟨c, _, rfl⟩ := List.mem_map.mp edgeMember
    by_cases left : color edge.1 = c
    · have right : color edge.2 ≠ c := fun h => proper edge present (left.trans h.symm)
      exact ⟨(pack edge.2.val c, false), by simp [edgeClause], assignment_false color edge.2 c right⟩
    · exact ⟨(pack edge.1.val c, false), by simp [edgeClause], assignment_false color edge.1 c left⟩

theorem colorable_of_encoding {vertices colors : Nat} {edges : List (Edge vertices)}
    {a : Nat → Bool} (satisfies : Formula.Holds a (encoding edges colors)) :
    Colorable edges colors := by
  classical
  have available (v : Fin vertices) : ∃ c : Fin colors, a (pack v.val c) = true := by
    have member : vertexClause colors v ∈ encoding edges colors := by
      exact List.mem_append_left _ (List.mem_map_of_mem (List.mem_finRange v))
    obtain ⟨lit, hlit, value⟩ := satisfies _ member
    obtain ⟨c, _, rfl⟩ := List.mem_map.mp hlit
    exact ⟨c, value⟩
  let color (v : Fin vertices) : Fin colors := Classical.choose (available v)
  refine ⟨color, ?_⟩
  intro edge present same
  let c := color edge.1
  have left : a (pack edge.1.val c) = true := Classical.choose_spec (available edge.1)
  have right : a (pack edge.2.val c) = true := by
    change a (pack edge.2.val (color edge.1)) = true
    rw [same]
    exact Classical.choose_spec (available edge.2)
  have member : edgeClause edge c ∈ encoding edges colors := by
    apply List.mem_append_right
    exact List.mem_flatMap.mpr
      ⟨edge, present, List.mem_map_of_mem (List.mem_finRange c)⟩
  obtain ⟨lit, hlit, value⟩ := satisfies _ member
  simp [edgeClause] at hlit
  rcases hlit with rfl | rfl
  · exact Bool.noConfusion (left.symm.trans value)
  · exact Bool.noConfusion (right.symm.trans value)

theorem encoding_satisfiable_iff {vertices : Nat} (edges : List (Edge vertices)) (colors : Nat) :
    (∃ a : Nat → Bool, Formula.Holds a (encoding edges colors)) ↔ Colorable edges colors := by
  constructor
  · rintro ⟨a, satisfies⟩
    exact colorable_of_encoding satisfies
  · rintro ⟨color, proper⟩
    exact ⟨assignment color, encoding_of_proper proper⟩

theorem no_coloring {vertices colors : Nat} {edges : List (Edge vertices)}
    (unsat : Formula.Unsat (encoding edges colors)) : ¬Colorable edges colors := by
  intro coloring
  obtain ⟨a, satisfies⟩ := (encoding_satisfiable_iff edges colors).mpr coloring
  exact unsat a satisfies

def properCheck {vertices colors : Nat}
    (edges : List (Edge vertices)) (color : Fin vertices → Fin colors) : Bool :=
  edges.all fun edge => decide (color edge.1 ≠ color edge.2)

theorem properCheck_sound {vertices colors : Nat} {edges : List (Edge vertices)}
    {color : Fin vertices → Fin colors} (checked : properCheck edges color = true) :
    Proper edges color := by
  intro edge present
  exact of_decide_eq_true (List.all_eq_true.mp checked edge present)

end TruthHarness.Coloring
