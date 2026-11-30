namespace TruthHarness.Cyclotomic

def crossesLabelCut (cut : Nat) (edge : Nat × Nat) : Prop :=
  edge.1 < cut ∧ cut ≤ edge.2

instance (cut : Nat) (edge : Nat × Nat) : Decidable (crossesLabelCut cut edge) := by
  unfold crossesLabelCut
  infer_instance

theorem exact_unit_pair_across_cut {denominator base inverse modulus : Int}
    {original inserted : List (Nat × List Int)} {cut : Nat} {edge : Nat × Nat}
    (originalLabels : original.all (fun point => decide (point.1 < cut)) = true)
    (insertedLabels : inserted.all (fun point => decide (cut ≤ point.1)) = true)
    (root : evaluate base phi42 % modulus = 0)
    (inverseRoot : evaluate base inverse42 % modulus = inverse % modulus)
    (crosses : crossesLabelCut cut edge) (unit : exactUnitPair denominator (original ++ inserted) edge) :
    edge ∈ residueRows modulus denominator (pointResidues base inverse modulus original)
      (pointResidues base inverse modulus inserted) := by
  obtain ⟨ordered, left, right, leftMem, rightMem, norm⟩ := unit
  have inOriginal : (edge.1, left) ∈ original := by
    rcases List.mem_append.mp leftMem with found | wrong
    · exact found
    · have tooHigh : cut ≤ edge.1 := of_decide_eq_true (List.all_eq_true.mp insertedLabels _ wrong)
      exact False.elim (Nat.not_le_of_lt crosses.1 tooHigh)
  have inInserted : (edge.2, right) ∈ inserted := by
    rcases List.mem_append.mp rightMem with wrong | found
    · have tooLow : edge.2 < cut := of_decide_eq_true (List.all_eq_true.mp originalLabels _ wrong)
      exact False.elim (Nat.not_le_of_lt tooLow crosses.2)
    · exact found
  unfold residueRows
  apply List.mem_flatMap.mpr
  refine ⟨(edge.1, project base inverse modulus left), List.mem_map.mpr ⟨_, inOriginal, rfl⟩, ?_⟩
  apply List.mem_filterMap.mpr
  refine ⟨(edge.2, project base inverse modulus right), List.mem_map.mpr ⟨_, inInserted, rfl⟩, ?_⟩
  simp [ordered, projected_unit norm root inverseRoot]

end TruthHarness.Cyclotomic
