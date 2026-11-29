
private theorem rational_rows_mul_zero {n : Nat} (coefficients : Fin (n + 1) → Rat)
    (matrix : Fin n → Fin n → Rat) :
    rationalRowProduct coefficients (Fin.cases (fun _ => 0) matrix) =
      rationalRowProduct (fun i => coefficients i.succ) matrix := by
  funext j
  unfold rationalRowProduct
  rw [rat_rows_succ]
  change coefficients 0 * 0 + rationalRowSum (fun i => coefficients i.succ * matrix i j) = _
  rw [Rat.mul_zero, Rat.zero_add]

private theorem rational_kernel_of_square_right_inverse {n : Nat}
    (A B : Fin n → Fin n → Rat) (right : rationalMatrixProduct A B = rationalUnitRows n)
    (row : Fin n → Rat) (vanishes : rationalRowProduct row B = fun _ => 0) : row = fun _ => 0 := by
  apply Classical.byContradiction
  intro live
  let more : Fin (n + 1) → Fin n → Rat := Fin.cases row A
  obtain ⟨weights, ⟨entry, active⟩, relation⟩ := rational_dependent_rows n (Nat.lt_succ_self n) more
  have transformed := congrArg (fun vector => rationalRowProduct vector B) relation
  rw [rational_zero_product, rational_row_product_compose] at transformed
  have factors : (fun i => rationalRowProduct (more i) B) =
      Fin.cases (fun _ => 0) (rationalUnitRows n) := by
    funext i
    refine Fin.cases ?_ ?_ i
    · exact vanishes
    · intro j
      exact congrFun right j
  rw [factors, rational_rows_mul_zero, rational_unit_product] at transformed
  have headZero : weights 0 = 0 := by
    by_cases zero : weights 0 = 0
    · exact zero
    · exfalso
      apply live
      funext j
      have head := congrFun relation j
      unfold rationalRowProduct at head
      rw [rat_rows_succ] at head
      change weights 0 * row j + rationalRowSum (fun i => weights i.succ * A i j) = 0 at head
      have tail : (fun i => weights i.succ * A i j) = (fun _ => 0) := by
        funext i
        rw [congrFun transformed i, Rat.zero_mul]
      rw [tail, rat_rows_zero, Rat.add_zero] at head
      exact (Rat.mul_eq_zero.mp head).resolve_left zero
  apply active
  refine Fin.cases ?_ ?_ entry
  · exact headZero
  · intro i
    exact congrFun transformed i

private theorem rational_sub_row_product {n m : Nat}
    (first second : Fin n → Rat) (matrix : Fin n → Fin m → Rat) :
    rationalRowProduct (fun i => first i - second i) matrix =
      fun j => rationalRowProduct first matrix j - rationalRowProduct second matrix j := by
  funext col
  unfold rationalRowProduct
  simp only [Rat.sub_eq_add_neg, Rat.add_mul, Rat.neg_mul, rat_rows_add, rat_rows_neg]

private theorem rational_square_right_inverse {n : Nat}
    (A B : Fin n → Fin n → Rat) (right : rationalMatrixProduct A B = rationalUnitRows n) :
    rationalMatrixProduct B A = rationalUnitRows n := by
  funext i
  have multiplied : rationalRowProduct (rationalMatrixProduct B A i) B = B i := by
    unfold rationalMatrixProduct
    rw [rational_row_product_compose]
    change rationalRowProduct (B i) (rationalMatrixProduct A B) = B i
    rw [right, rational_unit_product]
  have unit : rationalRowProduct (rationalUnitRows n i) B = B i := by
    funext j
    unfold rationalRowProduct
    have entries : (fun d => rationalUnitRows n i d * B d j) =
        (fun d => if d = i then B d j else 0) := by
      funext d
      by_cases same : d = i
      · simp [same, rationalUnitRows, Rat.one_mul]
      · simp [same, Ne.symm same, rationalUnitRows, Rat.zero_mul]
    rw [entries, rat_rows_single]
  let difference : Fin n → Rat := fun j => rationalMatrixProduct B A i j - rationalUnitRows n i j
  have null : rationalRowProduct difference B = fun _ => 0 := by
    unfold difference
    rw [rational_sub_row_product, multiplied, unit]
    simp [Rat.sub_self]
  have equal := rational_kernel_of_square_right_inverse A B right difference null
  funext j
  have eq : rationalMatrixProduct B A i j - rationalUnitRows n i j = 0 := congrFun equal j
  have moved := congrArg (fun value : Rat => value + rationalUnitRows n i j) eq
  simpa only [Rat.sub_eq_add_neg, Rat.add_assoc, Rat.neg_add_cancel, Rat.add_zero, Rat.zero_add] using moved

def rationalWordMatrix {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) : List Symbol → Fin n → Fin n → Rat
  | [] => rationalUnitRows n
  | letter :: rest => rationalMatrixProduct (matrices letter) (rationalWordMatrix matrices rest)

def rationalShiftedHankel {Symbol : Type} {rank : Nat} (series : List Symbol → Rat)
    (pre tail : Fin rank → List Symbol) (word : List Symbol) : Fin rank → Fin rank → Rat :=
  fun i j => series (pre i ++ word ++ tail j)

private theorem rational_word_matrix_run {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (row : Fin n → Rat) (word : List Symbol) :
    rationalRowProduct row (rationalWordMatrix matrices word) = rationalAutomataRun matrices row word := by
  induction word generalizing row with
  | nil => exact rational_unit_product row
  | cons letter rest previous =>
    simp only [rationalWordMatrix, rationalAutomataRun]
    change rationalRowProduct row (fun i => rationalRowProduct (matrices letter i) (rationalWordMatrix matrices rest)) = _
    rw [← rational_row_product_compose]
    exact previous (rationalRowProduct row (matrices letter))

theorem rational_automata_shifted_trace_nonnegative {Symbol : Type} {rank : Nat}
    (matrices : Symbol → Fin rank → Fin rank → Rat) (initial final : Fin rank → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol) (word : List Symbol)
    (inverse : Fin rank → Fin rank → Rat)
    (nonnegative : ∀ symbol i j, 0 ≤ matrices symbol i j)
    (agrees : ∀ input, rationalAutomataOutput (rationalAutomataRun matrices initial input) final = series input)
    (rightInverse : rationalMatrixProduct (rationalHankel series pre tail) inverse = rationalUnitRows rank) :
    0 ≤ rationalTrace (rationalMatrixProduct (rationalShiftedHankel series pre tail word) inverse) := by
  let P (i : Fin rank) := rationalAutomataRun matrices initial (pre i)
  let Q (i j : Fin rank) := rationalAutomataColumn matrices final (tail j) i
  let W := rationalWordMatrix matrices word
  have bases : rationalMatrixProduct P Q = rationalHankel series pre tail := by
    funext i j
    have value := agrees (pre i ++ tail j)
    rw [rational_run_append, rational_column_output] at value
    exact value
  have shifted : rationalMatrixProduct (rationalMatrixProduct P W) Q = rationalShiftedHankel series pre tail word := by
    funext i j
    have value := agrees (pre i ++ word ++ tail j)
    rw [rational_run_append, rational_run_append, rational_column_output, ← rational_word_matrix_run] at value
    exact value
  let K := rationalMatrixProduct Q inverse
  have right : rationalMatrixProduct P K = rationalUnitRows rank := by
    unfold K
    rw [← rational_matrix_product_assoc, bases, rightInverse]
  have left := rational_square_right_inverse P K right
  have same : rationalTrace (rationalMatrixProduct (rationalShiftedHankel series pre tail word) inverse) =
      rationalTrace W := by
    rw [← shifted, rational_matrix_product_assoc _ Q inverse, rational_trace_cycle]
    change rationalTrace (rationalMatrixProduct K (rationalMatrixProduct P W)) = _
    rw [← rational_matrix_product_assoc, left]
    congr 1
    funext i j
    unfold rationalMatrixProduct rationalRowProduct
    have entries : (fun d => rationalUnitRows rank i d * W d j) =
        (fun d => if d = i then W d j else 0) := by
      funext d
      by_cases equal : d = i
      · simp [equal, rationalUnitRows, Rat.one_mul]
      · simp [equal, Ne.symm equal, rationalUnitRows, Rat.zero_mul]
    rw [entries, rat_rows_single]
  have wordNonnegative (input : List Symbol) : ∀ i j, 0 ≤ rationalWordMatrix matrices input i j := by
    induction input with
    | nil =>
      intro i j
      by_cases same : i = j
      · simp only [rationalWordMatrix, rationalUnitRows, same, ite_true]
        decide
      · simp [rationalWordMatrix, rationalUnitRows, same]
    | cons letter rest previous =>
      intro i j
      exact rational_row_nonnegative (matrices letter i) _ (nonnegative letter i) previous j
  rw [same]
  unfold rationalTrace
  rw [← rat_rows_zero rank]
  exact rat_rows_mono _ _ (fun i => wordNonnegative word i i)
