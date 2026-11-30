namespace TruthHarness.Rup

def negateCube (cube : Clause) : Clause := cube.map fun lit => (lit.1, !lit.2)

theorem negate_cube_holds {a : Nat → Bool} {cube : Clause} (notCube : ¬ TrailHolds a cube) :
    Clause.Holds a (negateCube cube) := by
  apply Classical.byContradiction
  intro noNegation
  apply notCube
  intro lit member
  have bad : ¬ Lit.Holds a (lit.1, !lit.2) := by
    intro holds
    exact noNegation ⟨_, List.mem_map.mpr ⟨lit, member, rfl⟩, holds⟩
  cases actual : a lit.1 <;> cases wanted : lit.2 <;> simp_all [Lit.Holds]

theorem unsat_of_subformula {smaller larger : Formula}
    (subset : ∀ clause ∈ smaller, ∃ source ∈ larger, ∀ lit ∈ source, lit ∈ clause)
    (closed : Formula.Unsat smaller) :
    Formula.Unsat larger := by
  intro a holds
  apply closed a
  intro clause member
  obtain ⟨source, present, literals⟩ := subset clause member
  obtain ⟨lit, inSource, satisfied⟩ := holds source present
  exact ⟨lit, literals lit inSource, satisfied⟩

theorem unsat_of_case_coverage {formula : Formula} {cubes : List Clause}
    (closed : ∀ cube ∈ cubes, Formula.Unsat (assumeCube formula cube))
    (covers : Formula.Unsat (formula ++ cubes.map negateCube)) :
    Formula.Unsat formula := by
  intro a holds
  apply covers a
  intro clause member
  rcases List.mem_append.mp member with original | negated
  · exact holds clause original
  · obtain ⟨cube, inCubes, rfl⟩ := List.mem_map.mp negated
    exact negate_cube_holds fun assumptions => closed cube inCubes a (holds_assumeCube holds assumptions)

end TruthHarness.Rup
