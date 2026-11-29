
private theorem bounded_trace_contribution_le_sum {n : Nat} (entries : Fin n → Rat)
    (nonnegative : ∀ i, 0 ≤ entries i) (chosen : Fin n) :
    entries chosen ≤ rationalRowSum entries := by
  rw [← rat_rows_single entries chosen]
  apply rat_rows_mono
  intro i
  by_cases same : i = chosen
  · simp [same]
  · simpa [same] using nonnegative i

theorem rational_nonnegative_matrix_entry_sandwich {n : Nat}
    (x y : Fin n → Rat) (transition : Fin n → Fin n → Rat)
    (xNonnegative : ∀ i, 0 ≤ x i) (yNonnegative : ∀ i, 0 ≤ y i)
    (nonnegative : ∀ i j, 0 ≤ transition i j) (i j : Fin n) :
    x i * (transition i j * y j) ≤ rationalAutomataOutput (rationalRowProduct x transition) y := by
  let projected (k : Fin n) := rationalAutomataOutput (transition k) y
  have terms (k : Fin n) : ∀ l, 0 ≤ transition k l * y l :=
    fun l => Rat.mul_nonneg (nonnegative k l) (yNonnegative l)
  have positive (k : Fin n) : 0 ≤ projected k := by
    change 0 ≤ rationalRowSum (fun l => transition k l * y l)
    rw [← rat_rows_zero n]
    exact rat_rows_mono _ _ (terms k)
  have chosen : transition i j * y j ≤ projected i :=
    bounded_trace_contribution_le_sum _ (terms i) j
  have outer : x i * projected i ≤ rationalRowSum (fun k => x k * projected k) :=
    bounded_trace_contribution_le_sum _ (fun k => Rat.mul_nonneg (xNonnegative k) (positive k)) i
  have equality : rationalAutomataOutput (rationalRowProduct x transition) y =
      rationalRowSum (fun k => x k * projected k) :=
    congrFun (rational_row_product_compose x transition (fun k (_ : Fin 1) => y k)) 0
  rw [equality]
  exact Rat.le_trans (Rat.mul_le_mul_of_nonneg_left chosen (xNonnegative i)) outer
