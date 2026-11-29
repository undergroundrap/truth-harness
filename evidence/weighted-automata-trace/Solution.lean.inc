
def rationalMatrixProduct {n m r : Nat} (left : Fin n → Fin m → Rat) (right : Fin m → Fin r → Rat) :
    Fin n → Fin r → Rat :=
  fun i => rationalRowProduct (left i) right

def rationalTrace {n : Nat} (matrix : Fin n → Fin n → Rat) : Rat :=
  rationalRowSum (fun i => matrix i i)

private theorem rational_matrix_product_assoc {n m r s : Nat}
    (P : Fin n → Fin m → Rat) (Q : Fin m → Fin r → Rat) (R : Fin r → Fin s → Rat) :
    rationalMatrixProduct (rationalMatrixProduct P Q) R =
      rationalMatrixProduct P (rationalMatrixProduct Q R) := by
  funext i
  exact rational_row_product_compose (P i) Q R

private theorem rational_trace_cycle {n m : Nat} (P : Fin n → Fin m → Rat) (Q : Fin m → Fin n → Rat) :
    rationalTrace (rationalMatrixProduct P Q) = rationalTrace (rationalMatrixProduct Q P) := by
  change rationalRowSum (fun i => rationalRowSum (fun j => P i j * Q j i)) =
    rationalRowSum (fun j => rationalRowSum (fun i => Q j i * P i j))
  rw [rat_rows_swap]
  congr 1
  funext j
  congr 1
  funext i
  exact Rat.mul_comm _ _

private theorem rational_double_le_square (a b : Rat) : a * b + a * b ≤ a * a + b * b := by
  have nonneg : 0 ≤ (a - b) * (a - b) := by
    rcases Rat.le_total (a := 0) (b := a - b) with ge | le
    · exact Rat.mul_nonneg ge ge
    · have negated : 0 ≤ -(a - b) := by simpa only [Rat.neg_zero] using (Rat.neg_le_neg le)
      have both := Rat.mul_nonneg negated negated
      simpa only [Rat.neg_mul, Rat.mul_neg, Rat.neg_neg] using both
  have expand : (a - b) * (a - b) = (a * a + b * b) - (a * b + a * b) := by
    simp only [Rat.sub_eq_add_neg, Rat.mul_add, Rat.add_mul, Rat.neg_mul, Rat.mul_neg, Rat.neg_neg,
      Rat.mul_comm b a, Rat.neg_add]
    ac_rfl
  exact (Rat.le_iff_sub_nonneg _ _).mpr (expand ▸ nonneg)

private theorem rational_sum_square_bound {n : Nat} (v : Fin n → Rat) :
    rationalRowSum v * rationalRowSum v ≤
      (n : Rat) * rationalRowSum (fun i => v i * v i) := by
  let square (i : Fin n) := v i * v i
  let sum := rationalRowSum v
  let q := rationalRowSum square
  have double : rationalRowSum (fun i => rationalRowSum (fun j => v i * v j + v i * v j)) =
      sum * sum + sum * sum := by
    simp only [rat_rows_add, rat_rows_left_mul, rat_rows_right_mul, sum]
  have squares : rationalRowSum (fun i => rationalRowSum (fun j => square i + square j)) =
      (n : Rat) * q + (n : Rat) * q := by
    simp only [rat_rows_add, rat_rows_const, rat_rows_left_mul, q]
  have total := rat_rows_mono
    (fun i => rationalRowSum (fun j => v i * v j + v i * v j))
    (fun i => rationalRowSum (fun j => square i + square j))
    (fun i => rat_rows_mono _ _ (fun j => rational_double_le_square (v i) (v j)))
  rw [double, squares] at total
  have twice (x : Rat) : x + x = x * (1 + 1) := by rw [Rat.mul_add, Rat.mul_one]
  rw [twice (sum * sum), twice ((n : Rat) * q)] at total
  exact Rat.le_of_mul_le_mul_right total (by decide +kernel)

theorem rational_nonnegative_trace_bound {rank width : Nat} (H : Fin rank → Fin rank → Rat)
    (P : Fin rank → Fin width → Rat) (Q : Fin width → Fin rank → Rat)
    (pn : ∀ i j, 0 ≤ P i j) (qn : ∀ i j, 0 ≤ Q i j)
    (factor : rationalMatrixProduct P Q = H) :
    rationalTrace H * rationalTrace H ≤
      (width : Rat) * rationalTrace (rationalMatrixProduct H H) := by
  let reverse := rationalMatrixProduct Q P
  have diagonal : rationalTrace H = rationalTrace reverse := by rw [← factor, rational_trace_cycle]
  have cyclicSquare : rationalTrace (rationalMatrixProduct H H) =
      rationalTrace (rationalMatrixProduct reverse reverse) := by
    rw [← factor, rational_matrix_product_assoc P Q, rational_trace_cycle]
    rw [← rational_matrix_product_assoc Q P Q, rational_matrix_product_assoc reverse Q P]
  have reverseNonneg (i j : Fin width) : 0 ≤ reverse i j :=
    rational_row_nonnegative (Q i) P (qn i) pn j
  have squareEntries : rationalRowSum (fun i => reverse i i * reverse i i) ≤
      rationalTrace (rationalMatrixProduct reverse reverse) := by
    apply rat_rows_mono
    intro i
    exact rat_term_le_rows _ (fun j => Rat.mul_nonneg (reverseNonneg i j) (reverseNonneg j i)) i
  rw [diagonal, cyclicSquare]
  exact Rat.le_trans (rational_sum_square_bound (fun i => reverse i i))
    (Rat.mul_le_mul_of_nonneg_left squareEntries Rat.natCast_nonneg)

theorem rational_automata_trace_state_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol) (rowScale : Fin rank → Rat)
    (mn : ∀ a i j, 0 ≤ matrices a i j) (initialNonnegative : ∀ i, 0 ≤ initial i)
    (finalNonnegative : ∀ i, 0 ≤ final i) (scaleNonnegative : ∀ i, 0 ≤ rowScale i)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word) :
    let H : Fin rank → Fin rank → Rat := fun i j => rowScale i * rationalHankel series pre tail i j
    rationalTrace H * rationalTrace H ≤ (n : Rat) * rationalTrace (rationalMatrixProduct H H) := by
  have forward (word : List Symbol) (row : Fin n → Rat) (rn : ∀ i, 0 ≤ row i) :
      ∀ i, 0 ≤ rationalAutomataRun matrices row word i := by
    induction word generalizing row with
    | nil => exact rn
    | cons a rest previous =>
      exact previous (rationalRowProduct row (matrices a)) (rational_row_nonnegative row _ rn (mn a))
  have backward (word : List Symbol) : ∀ i, 0 ≤ rationalAutomataColumn matrices final word i := by
    induction word with
    | nil => exact finalNonnegative
    | cons a rest previous =>
      intro i
      exact rational_row_nonnegative (matrices a i) (fun j (_ : Fin 1) =>
        rationalAutomataColumn matrices final rest j) (mn a i) (fun j _ => previous j) 0
  dsimp only
  apply rational_nonnegative_trace_bound _
    (fun i s => rowScale i * rationalAutomataRun matrices initial (pre i) s)
    (fun s j => rationalAutomataColumn matrices final (tail j) s)
    (fun i s => Rat.mul_nonneg (scaleNonnegative i) (forward (pre i) initial initialNonnegative s))
    (fun s j => backward (tail j) s)
  funext i j
  have exactValue := agrees (pre i ++ tail j)
  rw [rational_run_append, rational_column_output] at exactValue
  unfold rationalMatrixProduct rationalRowProduct
  simp only [Rat.mul_assoc, rat_rows_left_mul]
  exact congrArg (fun value : Rat => rowScale i * value) exactValue
