
theorem rational_growth_bounds_useful_transition {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat) (rate cap : Rat)
    (startNonnegative : ∀ i, 0 ≤ initial i) (endNonnegative : ∀ i, 0 ≤ final i)
    (matrixNonnegative : ∀ a i j, 0 ≤ matrices a i j)
    (coefficientBound : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≤
      cap * rationalGrowthPower rate word.length)
    (pre middle tail : List Symbol) (i j : Fin n) :
    rationalAutomataRun matrices initial pre i *
      (rationalAutomataRun matrices (rationalUnitRows n i) middle j *
        rationalAutomataOutput (rationalAutomataRun matrices (rationalUnitRows n j) tail) final) ≤
      cap * rationalGrowthPower rate (pre ++ middle ++ tail).length := by
  sorry
