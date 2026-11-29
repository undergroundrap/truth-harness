
private theorem rational_growth_positive_output {n : Nat} (x y : Fin n → Rat)
    (xPositive : ∀ i, 0 ≤ x i) (yPositive : ∀ i, 0 ≤ y i) :
    0 ≤ rationalAutomataOutput x y := by
  change 0 ≤ rationalRowSum (fun i => x i * y i)
  rw [← rat_rows_zero n]
  exact rat_rows_mono _ _ (fun i => Rat.mul_nonneg (xPositive i) (yPositive i))

private theorem rational_growth_select {n : Nat} (row : Fin n) (values : Fin n → Rat) :
    rationalAutomataOutput (rationalUnitRows n row) values = values row := by
  change rationalRowSum (fun k => rationalUnitRows n row k * values k) = values row
  have selected : (fun k => rationalUnitRows n row k * values k) =
      (fun k => if k = row then values k else 0) := by
    funext k
    by_cases same : k = row
    · simp [same, rationalUnitRows, Rat.one_mul]
    · simp [same, Ne.symm same, rationalUnitRows, Rat.zero_mul]
  rw [selected, rat_rows_single]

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
  have forwardPositive (word : List Symbol) (x : Fin n → Rat) (positive : ∀ i, 0 ≤ x i) :
      ∀ i, 0 ≤ rationalAutomataRun matrices x word i := by
    induction word generalizing x with
    | nil => exact positive
    | cons a rest previous =>
      apply previous
      intro i
      exact rational_growth_positive_output x (fun j => matrices a j i) positive (fun j => matrixNonnegative a j i)
  have backwardPositive (word : List Symbol) : ∀ j, 0 ≤ rationalAutomataColumn matrices final word j := by
    induction word with
    | nil => exact endNonnegative
    | cons a rest previous =>
      intro j
      exact rational_growth_positive_output _ _ (matrixNonnegative a j) previous
  have unitPositive (row col : Fin n) : 0 ≤ rationalUnitRows n row col := by
    by_cases same : row = col
    · simp only [rationalUnitRows, same, ite_true]
      decide
    · simp only [rationalUnitRows, same, ite_false]
      exact Rat.le_refl
  let x := rationalAutomataRun matrices initial pre
  let y := rationalAutomataColumn matrices final tail
  let M := rationalWordMatrix matrices middle
  have rowEquality (row : Fin n) : rationalAutomataRun matrices (rationalUnitRows n row) middle = M row := by
    rw [← rational_word_matrix_run]
    funext col
    exact rational_growth_select row (fun k => M k col)
  have middlePositive (row col : Fin n) : 0 ≤ M row col := by
    rw [← rowEquality]
    exact forwardPositive middle _ (unitPositive row) col
  have exitWeight :
      rationalAutomataOutput (rationalAutomataRun matrices (rationalUnitRows n j) tail) final = y j := by
    rw [rational_column_output]
    exact rational_growth_select j y
  rw [rowEquality, exitWeight]
  apply Rat.le_trans (rational_nonnegative_matrix_entry_sandwich x y M
    (forwardPositive pre initial startNonnegative) (backwardPositive tail) middlePositive i j)
  rw [rational_word_matrix_run]
  change rationalAutomataOutput (rationalAutomataRun matrices (rationalAutomataRun matrices initial pre) middle)
    (rationalAutomataColumn matrices final tail) ≤ _
  rw [← rational_column_output, ← rational_run_append, ← rational_run_append]
  simpa only [List.append_assoc] using coefficientBound (pre ++ middle ++ tail)
