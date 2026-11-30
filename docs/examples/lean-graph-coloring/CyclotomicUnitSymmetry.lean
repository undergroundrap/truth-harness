namespace TruthHarness.Cyclotomic

theorem opposite_unit_direction {delta : List Int} {denominator : Int}
    (unit : unitModuloPhi42 delta denominator) : unitModuloPhi42 (delta.map (- ·)) denominator := by
  obtain ⟨quotient, equality⟩ := unit
  refine ⟨quotient, fun base => ?_⟩
  simpa only [evaluate_negate, Int.neg_mul, Int.mul_neg, Int.neg_neg] using equality base

end TruthHarness.Cyclotomic
