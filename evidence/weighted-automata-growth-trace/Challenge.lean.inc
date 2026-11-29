
def rationalGrowthPower (rate : Rat) (steps : Nat) : Rat :=
  Nat.rec 1 (fun _ previous => previous * rate) steps

theorem rational_weighted_growth_output_bound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final potential : Fin n → Rat)
    (rate cap : Rat) (rateNonnegative : 0 ≤ rate) (capNonnegative : 0 ≤ cap)
    (startNonnegative : ∀ i, 0 ≤ initial i) (endNonnegative : ∀ i, 0 ≤ final i)
    (matrixNonnegative : ∀ symbol i j, 0 ≤ matrices symbol i j)
    (endBound : ∀ i, final i ≤ cap * potential i)
    (matrixBound : ∀ symbol i, rationalAutomataOutput (matrices symbol i) potential ≤ rate * potential i) :
    ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≤
      rationalGrowthPower rate word.length * cap * rationalAutomataOutput initial potential := by
  sorry
