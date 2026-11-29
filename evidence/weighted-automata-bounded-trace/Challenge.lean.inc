
theorem rational_nonnegative_matrix_entry_sandwich {n : Nat}
    (x y : Fin n → Rat) (transition : Fin n → Fin n → Rat)
    (xNonnegative : ∀ i, 0 ≤ x i) (yNonnegative : ∀ i, 0 ≤ y i)
    (nonnegative : ∀ i j, 0 ≤ transition i j) (i j : Fin n) :
    x i * (transition i j * y j) ≤ rationalAutomataOutput (rationalRowProduct x transition) y := by
  sorry
