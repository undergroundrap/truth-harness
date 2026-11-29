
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
  have powerPositive (length : Nat) : 0 ≤ rationalGrowthPower rate length := by
    induction length with
    | zero =>
      change (0 : Rat) ≤ 1
      decide
    | succ length previous =>
      exact Rat.mul_nonneg previous rateNonnegative
  have columnBound (word : List Symbol) :
      (∀ i, 0 ≤ rationalAutomataColumn matrices final word i) ∧
      (∀ i, rationalAutomataColumn matrices final word i ≤ rationalGrowthPower rate word.length * cap * potential i) := by
    induction word with
    | nil =>
      refine ⟨endNonnegative, ?_⟩
      intro i
      change final i ≤ (1 : Rat) * cap * potential i
      simpa only [Rat.one_mul] using endBound i
    | cons symbol rest previous =>
      have factorPositive : 0 ≤ rationalGrowthPower rate rest.length * cap :=
        Rat.mul_nonneg (powerPositive rest.length) capNonnegative
      constructor
      · intro i
        change 0 ≤ rationalRowSum (fun j => matrices symbol i j * rationalAutomataColumn matrices final rest j)
        rw [← rat_rows_zero n]
        exact rat_rows_mono _ _ (fun j => Rat.mul_nonneg (matrixNonnegative symbol i j) (previous.1 j))
      · intro i
        let factor := rationalGrowthPower rate rest.length * cap
        change rationalRowSum (fun j => matrices symbol i j * rationalAutomataColumn matrices final rest j) ≤ _
        calc
          _ ≤ rationalRowSum (fun j => matrices symbol i j * (factor * potential j)) :=
            rat_rows_mono _ _ (fun j => Rat.mul_le_mul_of_nonneg_left (previous.2 j) (matrixNonnegative symbol i j))
          _ = factor * rationalAutomataOutput (matrices symbol i) potential := by
            unfold rationalAutomataOutput rationalRowProduct
            rw [← rat_rows_left_mul]
            apply congrArg rationalRowSum
            funext j
            change matrices symbol i j * (factor * potential j) = factor * (matrices symbol i j * potential j)
            rw [← Rat.mul_assoc, Rat.mul_comm (matrices symbol i j) factor, Rat.mul_assoc]
          _ ≤ factor * (rate * potential i) :=
            Rat.mul_le_mul_of_nonneg_left (matrixBound symbol i) factorPositive
          _ = rationalGrowthPower rate (symbol :: rest).length * cap * potential i := by
            change (rationalGrowthPower rate rest.length * cap) * (rate * potential i) =
              (rationalGrowthPower rate rest.length * rate) * cap * potential i
            simp only [Rat.mul_assoc]
            rw [← Rat.mul_assoc cap rate, Rat.mul_comm cap rate, Rat.mul_assoc]
  intro word
  rw [rational_column_output]
  let factor := rationalGrowthPower rate word.length * cap
  change rationalRowSum (fun j => initial j * rationalAutomataColumn matrices final word j) ≤
    factor * rationalRowSum (fun j => initial j * potential j)
  rw [← rat_rows_left_mul]
  apply rat_rows_mono
  intro j
  have limit := Rat.mul_le_mul_of_nonneg_left ((columnBound word).2 j) (startNonnegative j)
  change initial j * rationalAutomataColumn matrices final word j ≤ factor * (initial j * potential j)
  have rearrange : initial j * (factor * potential j) = factor * (initial j * potential j) := by
    rw [← Rat.mul_assoc, Rat.mul_comm (initial j) factor, Rat.mul_assoc]
  exact rearrange ▸ limit
