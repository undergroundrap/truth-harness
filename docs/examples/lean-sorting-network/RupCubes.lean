namespace TruthHarness.Rup

inductive CubeTree where
  | leaf
  | split (pivot : Nat) (positive negative : CubeTree)

def CubeTree.cubes : CubeTree → List Clause
  | .leaf => [[]]
  | .split pivot positive negative =>
      (positive.cubes.map fun cube => (pivot, true) :: cube) ++
        (negative.cubes.map fun cube => (pivot, false) :: cube)

def assumeCube (formula : Formula) (cube : Clause) : Formula := formula ++ cube.map (fun lit => [lit])

private theorem prepend_holds {a : Nat → Bool} {lit : Lit} {cube : Clause}
    (first : Lit.Holds a lit) (rest : TrailHolds a cube) : TrailHolds a (lit :: cube) := by
  intro value member
  rcases List.mem_cons.mp member with rfl | tail
  · exact first
  · exact rest value tail

theorem CubeTree.cover (tree : CubeTree) (a : Nat → Bool) :
    ∃ cube ∈ tree.cubes, TrailHolds a cube := by
  induction tree with
  | leaf => exact ⟨[], by simp [CubeTree.cubes], by simp [TrailHolds]⟩
  | split pivot positive negative ihTrue ihFalse =>
    cases decision : a pivot with
    | false =>
      obtain ⟨cube, member, holds⟩ := ihFalse
      have inRight : (pivot, false) :: cube ∈ negative.cubes.map (fun row => (pivot, false) :: row) :=
        List.mem_map.mpr ⟨cube, member, rfl⟩
      exact ⟨(pivot, false) :: cube, List.mem_append.mpr (Or.inr inRight), prepend_holds decision holds⟩
    | true =>
      obtain ⟨cube, member, holds⟩ := ihTrue
      have inLeft : (pivot, true) :: cube ∈ positive.cubes.map (fun row => (pivot, true) :: row) :=
        List.mem_map.mpr ⟨cube, member, rfl⟩
      exact ⟨(pivot, true) :: cube, List.mem_append.mpr (Or.inl inLeft), prepend_holds decision holds⟩

theorem holds_assumeCube {a : Nat → Bool} {formula : Formula} {cube : Clause}
    (holds : Formula.Holds a formula) (assumptions : TrailHolds a cube) :
    Formula.Holds a (assumeCube formula cube) := by
  intro clause member
  rcases List.mem_append.mp member with original | added
  · exact holds clause original
  · obtain ⟨lit, inCube, rfl⟩ := List.mem_map.mp added
    exact ⟨lit, by simp, assumptions lit inCube⟩

theorem unsat_of_cube_tree {formula : Formula} (tree : CubeTree)
    (closed : ∀ cube ∈ tree.cubes, Formula.Unsat (assumeCube formula cube)) : Formula.Unsat formula := by
  intro a holds
  obtain ⟨cube, member, assumptions⟩ := tree.cover a
  exact closed cube member a (holds_assumeCube holds assumptions)

end TruthHarness.Rup
