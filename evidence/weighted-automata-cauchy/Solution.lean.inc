
def rationalAddRow {n : Nat} (left right : Fin n → Rat) : Fin n → Rat :=
  fun i => left i + right i

def rationalScaleRow {n : Nat} (scale : Rat) (row : Fin n → Rat) : Fin n → Rat :=
  fun i => scale * row i

def rationalConcatMatrix {n m : Nat}
    (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat)
    (leftFinal : Fin n → Rat) (rightStart : Fin m → Rat) : Fin (n + m) → Fin (n + m) → Rat :=
  Fin.addCases
    (fun i => rationalPairRow (left i)
      (rationalScaleRow (rationalAutomataOutput (left i) leftFinal) rightStart))
    (fun i => rationalPairRow (fun _ => 0) (right i))

def rationalConvolution {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (leftFinal : Fin n → Rat) (rightStart rightFinal : Fin m → Rat) :
    (Fin n → Rat) → List Symbol → Rat
  | row, [] => rationalAutomataOutput row leftFinal * rationalAutomataOutput rightStart rightFinal
  | row, letter :: rest =>
    rationalAutomataOutput row leftFinal *
      rationalAutomataOutput (rationalAutomataRun right rightStart (letter :: rest)) rightFinal +
    rationalConvolution left right leftFinal rightStart rightFinal
      (rationalRowProduct row (left letter)) rest

private theorem rational_product_add_row {n m : Nat} (x y : Fin n → Rat) (M : Fin n → Fin m → Rat) :
    rationalRowProduct (rationalAddRow x y) M =
    rationalAddRow (rationalRowProduct x M) (rationalRowProduct y M) := by
  funext j
  simp [rationalRowProduct, rationalAddRow, Rat.add_mul, rat_rows_add]

private theorem rational_product_scale_row {n m : Nat} (s : Rat) (x : Fin n → Rat) (M : Fin n → Fin m → Rat) :
    rationalRowProduct (rationalScaleRow s x) M = rationalScaleRow s (rationalRowProduct x M) := by
  funext j
  simp [rationalRowProduct, rationalScaleRow, Rat.mul_assoc, rat_rows_left_mul]

private theorem rational_run_add_row {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (x y : Fin n → Rat) (word : List Symbol) :
    rationalAutomataRun matrices (rationalAddRow x y) word =
    rationalAddRow (rationalAutomataRun matrices x word) (rationalAutomataRun matrices y word) := by
  induction word generalizing x y with
  | nil => rfl
  | cons letter rest previous => simp [rationalAutomataRun, rational_product_add_row, previous]

private theorem rational_run_scale_row {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (s : Rat) (x : Fin n → Rat) (word : List Symbol) :
    rationalAutomataRun matrices (rationalScaleRow s x) word =
    rationalScaleRow s (rationalAutomataRun matrices x word) := by
  induction word generalizing x with
  | nil => rfl
  | cons letter rest previous => simp [rationalAutomataRun, rational_product_scale_row, previous]

private theorem rational_output_add_row {n : Nat} (x y final : Fin n → Rat) :
    rationalAutomataOutput (rationalAddRow x y) final =
    rationalAutomataOutput x final + rationalAutomataOutput y final := by
  exact congrFun (rational_product_add_row x y (fun i (_ : Fin 1) => final i)) 0

private theorem rational_output_scale_row {n : Nat} (s : Rat) (x final : Fin n → Rat) :
    rationalAutomataOutput (rationalScaleRow s x) final = s * rationalAutomataOutput x final := by
  exact congrFun (rational_product_scale_row s x (fun i (_ : Fin 1) => final i)) 0

private theorem rational_concat_step {n m : Nat}
    (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat)
    (leftFinal x : Fin n → Rat) (rightStart y : Fin m → Rat) :
    rationalRowProduct (rationalPairRow x y) (rationalConcatMatrix left right leftFinal rightStart) =
      rationalPairRow (rationalRowProduct x left)
        (rationalAddRow (rationalRowProduct y right)
          (rationalScaleRow (rationalAutomataOutput (rationalRowProduct x left) leftFinal) rightStart)) := by
  funext column
  refine Fin.addCases ?_ ?_ column
  · intro j
    have unchanged : ∀ i, rationalConcatMatrix left right leftFinal rightStart i (Fin.castAdd m j) =
        rationalPairMatrix left right i (Fin.castAdd m j) := by
      intro i
      refine Fin.addCases ?_ ?_ i
      · intro k
        simp [rationalConcatMatrix, rationalPairMatrix, rationalPairRow, Fin.addCases_left]
      · intro k
        simp [rationalConcatMatrix, rationalPairMatrix, rationalPairRow, Fin.addCases_left, Fin.addCases_right]
    have product : rationalRowProduct (rationalPairRow x y) (rationalConcatMatrix left right leftFinal rightStart)
        (Fin.castAdd m j) = rationalRowProduct (rationalPairRow x y) (rationalPairMatrix left right) (Fin.castAdd m j) := by
      simp [rationalRowProduct, unchanged]
    rw [product, rational_pair_product]
    simp [rationalPairRow, Fin.addCases_left]
  · intro j
    have entries :
        (fun i => rationalPairRow x y i * rationalConcatMatrix left right leftFinal rightStart i (Fin.natAdd n j)) =
          rationalPairRow
            (fun i => (x i * rationalAutomataOutput (left i) leftFinal) * rightStart j)
            (fun i => y i * right i j) := by
      funext i
      refine Fin.addCases ?_ ?_ i
      · intro k
        simp [rationalConcatMatrix, rationalPairRow, rationalScaleRow, Fin.addCases_left, Fin.addCases_right, Rat.mul_assoc]
      · intro k
        simp [rationalConcatMatrix, rationalPairRow, Fin.addCases_right]
    change rationalRowSum
      (fun i => rationalPairRow x y i * rationalConcatMatrix left right leftFinal rightStart i (Fin.natAdd n j)) = _
    rw [entries, rational_pair_sum, rat_rows_right_mul]
    have compose := congrFun (rational_row_product_compose x left (fun i (_ : Fin 1) => leftFinal i)) 0
    change rationalAutomataOutput (rationalRowProduct x left) leftFinal =
      rationalRowSum (fun i => x i * rationalAutomataOutput (left i) leftFinal) at compose
    rw [← compose]
    simp [rationalPairRow, Fin.addCases_right, rationalRowProduct, rationalAddRow, rationalScaleRow, Rat.add_comm]

theorem rational_automata_cauchy_product {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x leftFinal : Fin n → Rat) (y rightFinal : Fin m → Rat) :
    ∀ word, rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalConcatMatrix (left a) (right a) leftFinal y)
        (rationalPairRow x (rationalScaleRow (rationalAutomataOutput x leftFinal) y)) word)
      (rationalPairRow (fun _ => 0) rightFinal) =
    rationalConvolution left right leftFinal y rightFinal x word := by
  have zeroLeft (row : Fin n → Rat) : rationalAutomataOutput row (fun _ => 0) = 0 := by
    simp [rationalAutomataOutput, rationalRowProduct, Rat.mul_zero, rat_rows_zero]
  have accumulate (word : List Symbol) (row : Fin n → Rat) (prior : Fin m → Rat) :
      rationalAutomataOutput
        (rationalAutomataRun (fun a => rationalConcatMatrix (left a) (right a) leftFinal y)
          (rationalPairRow row (rationalAddRow prior (rationalScaleRow (rationalAutomataOutput row leftFinal) y))) word)
        (rationalPairRow (fun _ => 0) rightFinal) =
      rationalAutomataOutput (rationalAutomataRun right prior word) rightFinal +
        rationalConvolution left right leftFinal y rightFinal row word := by
    induction word generalizing row prior with
    | nil =>
      simp [rationalAutomataRun, rationalConvolution, rational_pair_output,
        zeroLeft, rational_output_add_row, rational_output_scale_row, Rat.zero_add]
    | cons letter rest previous =>
      simp only [rationalAutomataRun]
      rw [rational_concat_step]
      rw [previous]
      rw [rational_product_add_row, rational_product_scale_row, rational_run_add_row, rational_run_scale_row,
        rational_output_add_row, rational_output_scale_row]
      simp only [rationalConvolution, rationalAutomataRun, Rat.add_assoc]
  intro word
  have none (value : Fin m → Rat) : rationalAddRow (fun _ => 0) value = value := by
    funext i
    exact Rat.zero_add _
  have zeroRun : rationalAutomataRun right (fun _ => 0) word = (fun _ => 0) := by
    induction word with
    | nil => rfl
    | cons letter rest result =>
      simp only [rationalAutomataRun]
      rw [show rationalRowProduct (fun _ => 0) (right letter) = (fun _ => 0) from by
        funext j
        simp [rationalRowProduct, Rat.zero_mul, rat_rows_zero]]
      exact result
  have result := accumulate word x (fun _ => 0)
  rw [none, zeroRun] at result
  simpa [rationalAutomataOutput, rationalRowProduct, Rat.zero_mul, rat_rows_zero, Rat.zero_add] using result

private theorem rational_automata_sum {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x leftFinal : Fin n → Rat) (y rightFinal : Fin m → Rat) (word : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalPairMatrix (left a) (right a)) (rationalPairRow x y) word)
      (rationalPairRow leftFinal rightFinal) =
    rationalAutomataOutput (rationalAutomataRun left x word) leftFinal +
      rationalAutomataOutput (rationalAutomataRun right y word) rightFinal := by
  induction word generalizing x y with
  | nil => exact rational_pair_output x leftFinal y rightFinal
  | cons a rest previous =>
    simp only [rationalAutomataRun, rational_pair_product]
    exact previous (rationalRowProduct x (left a)) (rationalRowProduct y (right a))

theorem rational_automata_expression_operators {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x leftFinal : Fin n → Rat) (y rightFinal : Fin m → Rat) :
    (∀ word, rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalPairMatrix (left a) (right a)) (rationalPairRow x y) word)
      (rationalPairRow leftFinal rightFinal) =
      rationalAutomataOutput (rationalAutomataRun left x word) leftFinal +
        rationalAutomataOutput (rationalAutomataRun right y word) rightFinal) ∧
    (∀ word, rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalConcatMatrix (left a) (right a) leftFinal y)
        (rationalPairRow x (rationalScaleRow (rationalAutomataOutput x leftFinal) y)) word)
      (rationalPairRow (fun _ => 0) rightFinal) =
        rationalConvolution left right leftFinal y rightFinal x word) := by
  exact ⟨rational_automata_sum left right x leftFinal y rightFinal,
    rational_automata_cauchy_product left right x leftFinal y rightFinal⟩
