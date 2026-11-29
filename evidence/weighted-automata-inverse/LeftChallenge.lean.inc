
theorem rational_automata_left_inverse {Symbol : Type} {n : Nat}
    (model : RationalWordModel Symbol n) (nonzero : rationalModelCoefficient model [] ≠ 0) :
    ∀ word, rationalSplitConvolution (rationalModelCoefficient (rationalInverseModel model))
      (rationalModelCoefficient model) [] word = rationalDelta word := by
  sorry
