import Std

def rationalRowSum {n : Nat} (entry : Fin n → Rat) : Rat :=
  (List.ofFn entry).sum

def rationalRowProduct {n m : Nat} (row : Fin n → Rat) (matrix : Fin n → Fin m → Rat) : Fin m → Rat :=
  fun column => rationalRowSum fun index => row index * matrix index column

def rationalAutomataOutput {n : Nat} (row final : Fin n → Rat) : Rat :=
  rationalRowProduct row (fun index (_ : Fin 1) => final index) 0

def rationalAutomataRun {Symbol : Type} {n : Nat} (transitions : Symbol → Fin n → Fin n → Rat) :
    (Fin n → Rat) → List Symbol → (Fin n → Rat)
  | row, [] => row
  | row, symbol :: rest => rationalAutomataRun transitions (rationalRowProduct row (transitions symbol)) rest

private theorem rat_rows_succ {n : Nat} (entry : Fin (n + 1) → Rat) :
    rationalRowSum entry = entry 0 + rationalRowSum (fun j => entry j.succ) := by
  simp [rationalRowSum, List.ofFn_succ]

private theorem rat_rows_zero (n : Nat) : rationalRowSum (fun _ : Fin n => (0 : Rat)) = 0 := by
  induction n with
  | zero => rfl
  | succ n ih => simp [rat_rows_succ, ih, Rat.zero_add]

private theorem rat_rows_add {n : Nat} (first second : Fin n → Rat) :
    rationalRowSum (fun j => first j + second j) = rationalRowSum first + rationalRowSum second := by
  induction n with
  | zero => simp [rationalRowSum, Rat.zero_add]
  | succ n ih =>
    simp only [rat_rows_succ, ih]
    simp only [Rat.add_assoc, Rat.add_left_comm]

private theorem rat_rows_left_mul {n : Nat} (value : Rat) (entry : Fin n → Rat) :
    rationalRowSum (fun i => value * entry i) = value * rationalRowSum entry := by
  induction n with
  | zero => simp [rationalRowSum, Rat.mul_zero]
  | succ n ih => simp [rat_rows_succ, ih, Rat.mul_add]

private theorem rat_rows_right_mul {n : Nat} (value : Rat) (entry : Fin n → Rat) :
    rationalRowSum (fun i => entry i * value) = rationalRowSum entry * value := by
  induction n with
  | zero => simp [rationalRowSum, Rat.zero_mul]
  | succ n ih => simp [rat_rows_succ, ih, Rat.add_mul]

private theorem rat_rows_swap {n m : Nat} (entry : Fin n → Fin m → Rat) :
    rationalRowSum (fun i => rationalRowSum (entry i)) =
      rationalRowSum (fun j => rationalRowSum (fun i => entry i j)) := by
  induction n with
  | zero =>
    have empty (j : Fin m) : rationalRowSum (fun i : Fin 0 => entry i j) = 0 := rfl
    have outer : rationalRowSum (fun i : Fin 0 => rationalRowSum (entry i)) = 0 := rfl
    rw [outer]
    simp [empty, rat_rows_zero]
  | succ n previous =>
    rw [rat_rows_succ, previous (fun i => entry i.succ)]
    simp only [rat_rows_succ]
    exact (rat_rows_add (entry 0) (fun j => rationalRowSum (fun i : Fin n => entry i.succ j))).symm

theorem rational_row_product_compose {n middle m : Nat} (row : Fin n → Rat)
    (first : Fin n → Fin middle → Rat) (second : Fin middle → Fin m → Rat) :
    rationalRowProduct (rationalRowProduct row first) second =
      rationalRowProduct row (fun i => rationalRowProduct (first i) second) := by
  funext column
  unfold rationalRowProduct
  calc
    _ = rationalRowSum (fun j => rationalRowSum (fun i => (row i * first i j) * second j column)) := by
      apply congrArg (fun entry : Fin middle → Rat => rationalRowSum entry)
      funext j
      exact (rat_rows_right_mul (second j column) (fun i => row i * first i j)).symm
    _ = rationalRowSum (fun i => rationalRowSum (fun j => (row i * first i j) * second j column)) :=
      rat_rows_swap (fun j i => (row i * first i j) * second j column)
    _ = _ := by
      apply congrArg (fun entry : Fin n → Rat => rationalRowSum entry)
      funext i
      simp only [Rat.mul_assoc, rat_rows_left_mul]

theorem rational_automata_span_sound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat)
    (basis : Fin rank → Fin n → Rat) (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (start final : Fin n → Rat) (startCoordinates : Fin rank → Rat)
    (initial : rationalRowProduct startCoordinates basis = start)
    (closed : ∀ symbol i, rationalRowProduct (basis i) (matrices symbol) =
      rationalRowProduct (coefficients symbol i) basis)
    (invisible : ∀ i, rationalAutomataOutput (basis i) final = 0) :
    ∀ word, rationalAutomataOutput (rationalAutomataRun matrices start word) final = 0 := by
  have step (symbol : Symbol) (coordinate : Fin rank → Rat) :
      rationalRowProduct (rationalRowProduct coordinate basis) (matrices symbol) =
        rationalRowProduct (rationalRowProduct coordinate (coefficients symbol)) basis := by
    rw [rational_row_product_compose, rational_row_product_compose]
    have rows : (fun i => rationalRowProduct (basis i) (matrices symbol)) =
        (fun i => rationalRowProduct (coefficients symbol i) basis) := funext (closed symbol)
    rw [rows]
  have output (coordinate : Fin rank → Rat) :
      rationalAutomataOutput (rationalRowProduct coordinate basis) final = 0 := by
    unfold rationalAutomataOutput
    rw [rational_row_product_compose]
    change rationalRowSum (fun i => coordinate i * rationalAutomataOutput (basis i) final) = 0
    simp [invisible, Rat.mul_zero, rat_rows_zero]
  have loop (word : List Symbol) (coordinate : Fin rank → Rat) :
      rationalAutomataOutput (rationalAutomataRun matrices (rationalRowProduct coordinate basis) word) final = 0 := by
    induction word generalizing coordinate with
    | nil => exact output coordinate
    | cons symbol rest after =>
      simp only [rationalAutomataRun]
      rw [step]
      exact after (rationalRowProduct coordinate (coefficients symbol))
  intro word
  rw [← initial]
  exact loop word startCoordinates

def rationalPairRow {n m : Nat} (left : Fin n → Rat) (right : Fin m → Rat) : Fin (n + m) → Rat :=
  Fin.addCases left right

def rationalPairMatrix {n m : Nat} (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat) :
    Fin (n + m) → Fin (n + m) → Rat :=
  Fin.addCases
    (fun i => rationalPairRow (left i) (fun _ => 0))
    (fun j => rationalPairRow (fun _ => 0) (right j))

private theorem rational_pair_sum {n m : Nat} (left : Fin n → Rat) (right : Fin m → Rat) :
    rationalRowSum (rationalPairRow left right) = rationalRowSum left + rationalRowSum right := by
  unfold rationalRowSum
  rw [List.ofFn_add, List.sum_append]
  have before :
      (fun i : Fin n => rationalPairRow left right (Fin.castLE (Nat.le_add_right n m) i)) = left := by
    funext i
    exact Fin.addCases_left i
  rw [before]
  simp [rationalPairRow, Fin.addCases_right]

private theorem rational_pair_product {n m : Nat} (x : Fin n → Rat) (y : Fin m → Rat)
    (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat) :
    rationalRowProduct (rationalPairRow x y) (rationalPairMatrix left right) =
      rationalPairRow (rationalRowProduct x left) (rationalRowProduct y right) := by
  funext column
  refine Fin.addCases ?_ ?_ column
  · intro j
    simp only [rationalRowProduct, rationalPairRow, Fin.addCases_left]
    have entries :
        (fun i => rationalPairRow x y i * rationalPairMatrix left right i (Fin.castAdd m j)) =
          rationalPairRow (fun i => x i * left i j) (fun _ : Fin m => 0) := by
      funext i
      refine Fin.addCases ?_ ?_ i
      · intro k
        simp [rationalPairMatrix, rationalPairRow, Fin.addCases_left]
      · intro k
        simp [rationalPairMatrix, rationalPairRow, Fin.addCases_left, Fin.addCases_right, Rat.mul_zero]
    change rationalRowSum (fun i => rationalPairRow x y i * rationalPairMatrix left right i (Fin.castAdd m j)) = _
    rw [entries, rational_pair_sum, rat_rows_zero, Rat.add_zero]
  · intro j
    simp only [rationalRowProduct, rationalPairRow, Fin.addCases_right]
    have entries :
        (fun i => rationalPairRow x y i * rationalPairMatrix left right i (Fin.natAdd n j)) =
          rationalPairRow (fun _ : Fin n => 0) (fun i => y i * right i j) := by
      funext i
      refine Fin.addCases ?_ ?_ i
      · intro k
        simp [rationalPairMatrix, rationalPairRow, Fin.addCases_left, Fin.addCases_right, Rat.mul_zero]
      · intro k
        simp [rationalPairMatrix, rationalPairRow, Fin.addCases_right]
    change rationalRowSum (fun i => rationalPairRow x y i * rationalPairMatrix left right i (Fin.natAdd n j)) = _
    rw [entries, rational_pair_sum, rat_rows_zero, Rat.zero_add]

private theorem rational_pair_output {n m : Nat} (x f : Fin n → Rat) (y g : Fin m → Rat) :
    rationalAutomataOutput (rationalPairRow x y) (rationalPairRow f g) =
      rationalAutomataOutput x f + rationalAutomataOutput y g := by
  have entries :
      (fun i => rationalPairRow x y i * rationalPairRow f g i) =
        rationalPairRow (fun i => x i * f i) (fun j => y j * g j) := by
    funext i
    refine Fin.addCases ?_ ?_ i
    · intro k
      simp [rationalPairRow, Fin.addCases_left]
    · intro k
      simp [rationalPairRow, Fin.addCases_right]
  unfold rationalAutomataOutput rationalRowProduct
  rw [entries, rational_pair_sum]

private theorem rat_rows_neg {n : Nat} (entry : Fin n → Rat) :
    rationalRowSum (fun i => -entry i) = -rationalRowSum entry := by
  induction n with
  | zero => simp [rationalRowSum, Rat.neg_zero]
  | succ n ih => simp [rat_rows_succ, ih, Rat.neg_add]

private theorem rational_neg_product {n m : Nat} (row : Fin n → Rat) (matrix : Fin n → Fin m → Rat) :
    rationalRowProduct (fun i => -row i) matrix = fun j => -rationalRowProduct row matrix j := by
  funext j
  simp [rationalRowProduct, Rat.neg_mul, rat_rows_neg]

theorem rational_automata_signed_block_output {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x f : Fin n → Rat) (y g : Fin m → Rat) (word : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun symbol => rationalPairMatrix (left symbol) (right symbol))
        (rationalPairRow x (fun i => -y i)) word) (rationalPairRow f g) =
      rationalAutomataOutput (rationalAutomataRun left x word) f +
      -rationalAutomataOutput (rationalAutomataRun right y word) g := by
  induction word generalizing x y with
  | nil =>
    simp only [rationalAutomataRun]
    rw [rational_pair_output]
    unfold rationalAutomataOutput
    rw [rational_neg_product]
  | cons symbol rest previous =>
    simp only [rationalAutomataRun, rational_pair_product, rational_neg_product]
    exact previous (rationalRowProduct x (left symbol)) (rationalRowProduct y (right symbol))

theorem rational_weighted_automata_equivalent {Symbol : Type} {n m rank : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x f : Fin n → Rat) (y g : Fin m → Rat)
    (basis : Fin rank → Fin (n + m) → Rat)
    (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (startCoordinates : Fin rank → Rat)
    (initial : rationalRowProduct startCoordinates basis = rationalPairRow x (fun i => -y i))
    (closed : ∀ symbol i, rationalRowProduct (basis i) (rationalPairMatrix (left symbol) (right symbol)) =
      rationalRowProduct (coefficients symbol i) basis)
    (invisible : ∀ i, rationalAutomataOutput (basis i) (rationalPairRow f g) = 0) :
    ∀ word, rationalAutomataOutput (rationalAutomataRun left x word) f =
      rationalAutomataOutput (rationalAutomataRun right y word) g := by
  intro word
  have seen := rational_automata_span_sound
    (fun symbol => rationalPairMatrix (left symbol) (right symbol))
    basis coefficients (rationalPairRow x (fun i => -y i)) (rationalPairRow f g)
    startCoordinates initial closed invisible word
  rw [rational_automata_signed_block_output] at seen
  let other := rationalAutomataOutput (rationalAutomataRun right y word) g
  change rationalAutomataOutput (rationalAutomataRun left x word) f + -other = 0 at seen
  have moved := congrArg (fun value : Rat => value + other) seen
  simpa only [Rat.add_assoc, Rat.neg_add_cancel, Rat.add_zero, Rat.zero_add, other] using moved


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


def rationalFeedbackMatrix {n : Nat} (matrix : Fin n → Fin n → Rat) (start final : Fin n → Rat) :
    Fin n → Fin n → Rat :=
  fun i j => matrix i j + rationalAutomataOutput (matrix i) final * start j

def rationalStarChunks {Symbol : Type} (coefficient : List Symbol → Rat) :
    List Symbol → List Symbol → Rat
  | seen, [] => coefficient seen
  | seen, letter :: rest =>
    let next := seen ++ [letter]
    rationalStarChunks coefficient next rest +
      match rest with
      | [] => 0
      | _ :: _ => coefficient next * rationalStarChunks coefficient [] rest

def rationalStarCoefficient {Symbol : Type} (coefficient : List Symbol → Rat) : List Symbol → Rat
  | [] => 1
  | letter :: rest => rationalStarChunks coefficient [] (letter :: rest)

private theorem rational_feedback_step {n : Nat} (matrix : Fin n → Fin n → Rat)
    (start final row : Fin n → Rat) :
    rationalRowProduct row (rationalFeedbackMatrix matrix start final) =
      rationalAddRow (rationalRowProduct row matrix)
        (rationalScaleRow (rationalAutomataOutput (rationalRowProduct row matrix) final) start) := by
  funext j
  unfold rationalFeedbackMatrix rationalAddRow rationalScaleRow
  have compose := congrFun (rational_row_product_compose row matrix (fun i (_ : Fin 1) => final i)) 0
  change rationalAutomataOutput (rationalRowProduct row matrix) final =
    rationalRowSum (fun i => row i * rationalAutomataOutput (matrix i) final) at compose
  change rationalRowSum (fun i => row i * (matrix i j + rationalAutomataOutput (matrix i) final * start j)) =
    rationalRowSum (fun i => row i * matrix i j) +
      rationalAutomataOutput (rationalRowProduct row matrix) final * start j
  simp only [Rat.mul_add, rat_rows_add]
  rw [compose]
  congr 1
  simp only [← Rat.mul_assoc, rat_rows_right_mul]

private theorem rational_star_run_append {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start : Fin n → Rat) (before after : List Symbol) :
    rationalAutomataRun matrices start (before ++ after) =
      rationalAutomataRun matrices (rationalAutomataRun matrices start before) after := by
  induction before generalizing start with
  | nil => rfl
  | cons letter rest previous => exact previous (rationalRowProduct start (matrices letter))

private theorem rational_star_feedback_correct {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start final : Fin n → Rat)
    (proper : rationalAutomataOutput start final = 0) (seen remaining : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalFeedbackMatrix (matrices a) start final)
        (rationalAutomataRun matrices start seen) remaining) final =
    rationalStarChunks (fun word => rationalAutomataOutput (rationalAutomataRun matrices start word) final)
      seen remaining := by
  induction remaining generalizing seen with
  | nil => rfl
  | cons a rest previous =>
    have step : rationalAutomataRun matrices start (seen ++ [a]) =
        rationalRowProduct (rationalAutomataRun matrices start seen) (matrices a) := by
      rw [rational_star_run_append]
      rfl
    simp only [rationalAutomataRun]
    rw [rational_feedback_step, ← step, rational_run_add_row, rational_run_scale_row,
      rational_output_add_row, rational_output_scale_row, previous]
    change rationalStarChunks _ (seen ++ [a]) rest +
      rationalAutomataOutput (rationalAutomataRun matrices start (seen ++ [a])) final *
        rationalAutomataOutput
          (rationalAutomataRun (fun a => rationalFeedbackMatrix (matrices a) start final)
            (rationalAutomataRun matrices start []) rest) final = _
    rw [previous []]
    cases rest with
    | nil => simp [rationalStarChunks, rationalAutomataRun, proper, Rat.mul_zero]
    | cons b tail => rfl

theorem rational_automata_proper_star {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start final : Fin n → Rat)
    (proper : rationalAutomataOutput start final = 0) :
    ∀ word, rationalAutomataOutput
      (rationalAutomataRun
        (fun a => rationalPairMatrix (rationalFeedbackMatrix (matrices a) start final)
          (fun (_ _ : Fin 1) => 0))
        (rationalPairRow start (fun (_ : Fin 1) => 1)) word)
      (rationalPairRow final (fun (_ : Fin 1) => 1)) =
    rationalStarCoefficient
      (fun w => rationalAutomataOutput (rationalAutomataRun matrices start w) final) word := by
  intro word
  rw [rational_automata_sum]
  have zeroRow (row : Fin 1 → Rat) :
      rationalRowProduct row (fun (_ _ : Fin 1) => 0) = (fun _ => 0) := by
    funext i
    simp [rationalRowProduct, Rat.mul_zero, rat_rows_zero]
  have staysZero (w : List Symbol) :
      rationalAutomataRun (fun _ => (fun (_ _ : Fin 1) => 0)) (fun _ => 0) w = (fun _ => 0) := by
    induction w with
    | nil => rfl
    | cons a rest previous =>
      simp only [rationalAutomataRun, zeroRow]
      exact previous
  cases word with
  | nil =>
    simp only [rationalStarCoefficient, rationalAutomataRun, proper, Rat.zero_add]
    simp [rationalAutomataOutput, rationalRowProduct, rationalRowSum, Rat.mul_one, Rat.add_zero]
  | cons a rest =>
    have exactFeedback := rational_star_feedback_correct matrices start final proper [] (a :: rest)
    have emptyModule :
        rationalAutomataRun (fun _ => (fun (_ _ : Fin 1) => 0)) (fun (_ : Fin 1) => 1) (a :: rest) =
          (fun _ => 0) := by
      simp only [rationalAutomataRun, zeroRow, staysZero]
    rw [emptyModule]
    have emptyOutput : rationalAutomataOutput (fun (_ : Fin 1) => 0) (fun _ => 1) = 0 := by
      simp [rationalAutomataOutput, rationalRowProduct, rat_rows_zero]
    rw [emptyOutput, Rat.add_zero]
    exact exactFeedback


inductive RationalWordExpression (Symbol : Type) where
  | scalar : Rat → RationalWordExpression Symbol
  | letter : Symbol → Rat → RationalWordExpression Symbol
  | add : RationalWordExpression Symbol → RationalWordExpression Symbol → RationalWordExpression Symbol
  | concat : RationalWordExpression Symbol → RationalWordExpression Symbol → RationalWordExpression Symbol
  | star : RationalWordExpression Symbol → RationalWordExpression Symbol

def rationalSplitConvolution {Symbol : Type} (left right : List Symbol → Rat) :
    List Symbol → List Symbol → Rat
  | seen, [] => left seen * right []
  | seen, letter :: rest => left seen * right (letter :: rest) +
      rationalSplitConvolution left right (seen ++ [letter]) rest

def rationalExpressionCoefficient {Symbol : Type} [DecidableEq Symbol] :
    RationalWordExpression Symbol → List Symbol → Rat
  | .scalar value => fun word => if word = [] then value else 0
  | .letter symbol weight => fun word => if word = [symbol] then weight else 0
  | .add x y => fun word => rationalExpressionCoefficient x word + rationalExpressionCoefficient y word
  | .concat x y => rationalSplitConvolution (rationalExpressionCoefficient x) (rationalExpressionCoefficient y) []
  | .star body => rationalStarCoefficient (rationalExpressionCoefficient body)

structure RationalWordModel (Symbol : Type) (n : Nat) where
  initial : Fin n → Rat
  matrices : Symbol → Fin n → Fin n → Rat
  final : Fin n → Rat

def rationalModelCoefficient {Symbol : Type} {n : Nat} (model : RationalWordModel Symbol n)
    (word : List Symbol) : Rat :=
  rationalAutomataOutput (rationalAutomataRun model.matrices model.initial word) model.final

def rationalScalarModel (Symbol : Type) (value : Rat) : RationalWordModel Symbol 1 :=
  ⟨fun _ => value, fun _ _ _ => 0, fun _ => 1⟩

def rationalLetterModel {Symbol : Type} [DecidableEq Symbol] (letter : Symbol) (weight : Rat) :
    RationalWordModel Symbol 2 :=
  ⟨Fin.cases weight (fun _ => 0),
    fun input i j => Fin.cases (Fin.cases 0 (fun _ => if input = letter then 1 else 0) j) (fun _ => 0) i,
    Fin.cases 0 (fun _ => 1)⟩

def rationalSumModel {Symbol : Type} {n m : Nat}
    (left : RationalWordModel Symbol n) (right : RationalWordModel Symbol m) : RationalWordModel Symbol (n + m) :=
  ⟨rationalPairRow left.initial right.initial,
    fun a => rationalPairMatrix (left.matrices a) (right.matrices a),
    rationalPairRow left.final right.final⟩

def rationalProductModel {Symbol : Type} {n m : Nat}
    (left : RationalWordModel Symbol n) (right : RationalWordModel Symbol m) : RationalWordModel Symbol (n + m) :=
  ⟨rationalPairRow left.initial
      (rationalScaleRow (rationalAutomataOutput left.initial left.final) right.initial),
    fun a => rationalConcatMatrix (left.matrices a) (right.matrices a) left.final right.initial,
    rationalPairRow (fun _ => 0) right.final⟩

def rationalStarModel {Symbol : Type} {n : Nat} (model : RationalWordModel Symbol n) :
    RationalWordModel Symbol (n + 1) :=
  ⟨rationalPairRow model.initial (fun _ => 1),
    fun a => rationalPairMatrix (rationalFeedbackMatrix (model.matrices a) model.initial model.final)
      (fun _ _ => 0),
    rationalPairRow model.final (fun _ => 1)⟩

def rationalCompileWordExpression {Symbol : Type} [DecidableEq Symbol] :
    RationalWordExpression Symbol → Option (Sigma (RationalWordModel Symbol))
  | .scalar value => some ⟨1, rationalScalarModel Symbol value⟩
  | .letter letter weight => some ⟨2, rationalLetterModel letter weight⟩
  | .add x y => do
    let ⟨n, left⟩ ← rationalCompileWordExpression x
    let ⟨m, right⟩ ← rationalCompileWordExpression y
    pure ⟨n + m, rationalSumModel left right⟩
  | .concat x y => do
    let ⟨n, left⟩ ← rationalCompileWordExpression x
    let ⟨m, right⟩ ← rationalCompileWordExpression y
    pure ⟨n + m, rationalProductModel left right⟩
  | .star x => do
    let ⟨n, model⟩ ← rationalCompileWordExpression x
    if rationalModelCoefficient model [] = 0 then pure ⟨n + 1, rationalStarModel model⟩ else none

private theorem rational_zero_word_model {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (word : List Symbol) :
    rationalAutomataRun matrices (fun _ => 0) word = (fun _ => 0) := by
  induction word with
  | nil => rfl
  | cons letter rest prior =>
    simp only [rationalAutomataRun]
    rw [show rationalRowProduct (fun _ => 0) (matrices letter) = (fun _ => 0) from by
      funext column
      simp [rationalRowProduct, Rat.zero_mul, rat_rows_zero]]
    exact prior

private theorem rational_scalar_model_correct {Symbol : Type} (value : Rat) (word : List Symbol) :
    rationalModelCoefficient (rationalScalarModel Symbol value) word =
      (if word = [] then value else 0) := by
  cases word with
  | nil =>
    simp [rationalModelCoefficient, rationalScalarModel, rationalAutomataRun, rationalAutomataOutput,
      rationalRowProduct, rationalRowSum, Rat.mul_one, Rat.add_zero]
  | cons letter rest =>
    change rationalAutomataOutput
      (rationalAutomataRun (fun _ => (fun (_ _ : Fin 1) => 0))
        (rationalRowProduct (fun _ => value) (fun _ _ => 0)) rest) (fun _ => 1) = 0
    rw [show rationalRowProduct (fun (_ : Fin 1) => value) (fun (_ _ : Fin 1) => 0) = (fun _ => 0) from by
      funext column
      simp [rationalRowProduct, Rat.mul_zero, rat_rows_zero]]
    rw [rational_zero_word_model]
    simp [rationalAutomataOutput, rationalRowProduct, rat_rows_zero]

private theorem rational_letter_model_correct {Symbol : Type} [DecidableEq Symbol]
    (letter : Symbol) (weight : Rat) (word : List Symbol) :
    rationalModelCoefficient (rationalLetterModel letter weight) word =
      (if word = [letter] then weight else 0) := by
  let L := rationalLetterModel letter weight
  let coefficients (value : Rat) : Fin 2 → Rat := Fin.cases 0 (fun _ => value)
  have first (a : Symbol) : rationalRowProduct L.initial (L.matrices a) =
      coefficients (if a = letter then weight else 0) := by
    funext j
    refine Fin.cases ?_ ?_ j
    · simp [L, rationalLetterModel, coefficients, rationalRowProduct, rationalRowSum,
        Rat.mul_zero, Rat.add_zero]
    · intro column
      by_cases equal : a = letter <;> simp [L, rationalLetterModel, coefficients, rationalRowProduct,
        rationalRowSum, equal, Rat.mul_one, Rat.mul_zero, Rat.add_zero]
  have second (a : Symbol) (value : Rat) :
      rationalRowProduct (coefficients value) (L.matrices a) = (fun _ => 0) := by
    funext j
    simp [L, rationalLetterModel, coefficients, rationalRowProduct, rationalRowSum, Rat.zero_mul, Rat.mul_zero, Rat.add_zero]
  have readback (value : Rat) : rationalAutomataOutput (coefficients value) L.final = value := by
    simp [L, rationalLetterModel, coefficients, rationalAutomataOutput, rationalRowProduct,
      rationalRowSum, Rat.mul_one, Rat.mul_zero, Rat.add_zero, Rat.zero_add]
  change rationalModelCoefficient L word = _
  cases word with
  | nil =>
    simp [L, rationalLetterModel, rationalModelCoefficient, rationalAutomataRun, rationalAutomataOutput,
      rationalRowProduct, rationalRowSum, Rat.mul_zero, Rat.add_zero]
  | cons a rest =>
    unfold rationalModelCoefficient
    simp only [rationalAutomataRun]
    rw [first]
    cases rest with
    | nil => simp [rationalAutomataRun, readback]
    | cons b rest =>
      simp only [rationalAutomataRun, second, rational_zero_word_model]
      simp [rationalAutomataOutput, rationalRowProduct, rat_rows_zero]

private theorem rational_product_model_correct {Symbol : Type} {n m : Nat}
    (left : RationalWordModel Symbol n) (right : RationalWordModel Symbol m) (word : List Symbol) :
    rationalModelCoefficient (rationalProductModel left right) word =
    rationalSplitConvolution (rationalModelCoefficient left) (rationalModelCoefficient right) [] word := by
  unfold rationalModelCoefficient rationalProductModel
  rw [rational_automata_cauchy_product]
  have split (w pre : List Symbol) :
      rationalConvolution left.matrices right.matrices left.final right.initial right.final
        (rationalAutomataRun left.matrices left.initial pre) w =
      rationalSplitConvolution (rationalModelCoefficient left) (rationalModelCoefficient right) pre w := by
    induction w generalizing pre with
    | nil => rfl
    | cons a rest previous =>
      have advance :
          rationalAutomataRun left.matrices left.initial (pre ++ [a]) =
            rationalRowProduct (rationalAutomataRun left.matrices left.initial pre) (left.matrices a) := by
        rw [rational_star_run_append]
        rfl
      simp only [rationalConvolution, rationalSplitConvolution, ← advance, previous, rationalModelCoefficient]
  exact split word []

theorem rational_word_compiler_sound {Symbol : Type} [DecidableEq Symbol]
    (expression : RationalWordExpression Symbol) (compiled : Sigma (RationalWordModel Symbol))
    (checked : rationalCompileWordExpression expression = some compiled) :
    ∀ word, rationalModelCoefficient compiled.2 word = rationalExpressionCoefficient expression word := by
  induction expression generalizing compiled with
  | scalar value =>
    simp only [rationalCompileWordExpression, Option.some.injEq] at checked
    subst compiled
    exact rational_scalar_model_correct value
  | letter letter weight =>
    simp only [rationalCompileWordExpression, Option.some.injEq] at checked
    subst compiled
    exact rational_letter_model_correct letter weight
  | add x y leftOK rightOK =>
    cases leftResult : rationalCompileWordExpression x with
    | none => simp [rationalCompileWordExpression, leftResult] at checked
    | some left =>
      cases rightResult : rationalCompileWordExpression y with
      | none => simp [rationalCompileWordExpression, leftResult, rightResult] at checked
      | some right =>
        rcases left with ⟨n, left⟩
        rcases right with ⟨m, right⟩
        simp [rationalCompileWordExpression, leftResult, rightResult] at checked
        subst compiled
        intro word
        have value := rational_automata_sum left.matrices right.matrices left.initial left.final right.initial right.final word
        change rationalModelCoefficient (rationalSumModel left right) word =
          rationalModelCoefficient left word + rationalModelCoefficient right word at value
        simpa only [rationalExpressionCoefficient, ← leftOK _ leftResult, ← rightOK _ rightResult] using value
  | concat x y leftOK rightOK =>
    cases leftResult : rationalCompileWordExpression x with
    | none => simp [rationalCompileWordExpression, leftResult] at checked
    | some left =>
      cases rightResult : rationalCompileWordExpression y with
      | none => simp [rationalCompileWordExpression, leftResult, rightResult] at checked
      | some right =>
        rcases left with ⟨n, left⟩
        rcases right with ⟨m, right⟩
        simp [rationalCompileWordExpression, leftResult, rightResult] at checked
        subst compiled
        intro word
        rw [rational_product_model_correct, rationalExpressionCoefficient]
        have l : rationalModelCoefficient left = rationalExpressionCoefficient x := funext (leftOK _ leftResult)
        have r : rationalModelCoefficient right = rationalExpressionCoefficient y := funext (rightOK _ rightResult)
        rw [l, r]
  | star x innerOK =>
    cases inner : rationalCompileWordExpression x with
    | none => simp [rationalCompileWordExpression, inner] at checked
    | some packed =>
      rcases packed with ⟨n, model⟩
      by_cases proper : rationalModelCoefficient model [] = 0
      · simp [rationalCompileWordExpression, inner, proper] at checked
        subst compiled
        intro word
        have value := rational_automata_proper_star model.matrices model.initial model.final proper word
        change rationalModelCoefficient (rationalStarModel model) word =
          rationalStarCoefficient (rationalModelCoefficient model) word at value
        have same : rationalModelCoefficient model = rationalExpressionCoefficient x := funext (innerOK _ inner)
        rw [same] at value
        exact value
      · simp [rationalCompileWordExpression, inner, proper] at checked


def rationalAutomataWordCost {Symbol : Type} (price : Symbol → Nat) : List Symbol → Nat
  | [] => 0
  | symbol :: rest => price symbol + rationalAutomataWordCost price rest

def rationalCostSupport {rank : Nat} (tag : Fin rank → Nat) (budget : Nat)
    (coordinate : Fin rank → Rat) : Prop :=
  ∀ i, budget < tag i → coordinate i = 0

theorem rational_automata_cost_span_sound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat)
    (basis : Fin rank → Fin n → Rat) (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (start final : Fin n → Rat) (startCoordinates : Fin rank → Rat)
    (price : Symbol → Nat) (tag : Fin rank → Nat) (limit : Nat)
    (initial : rationalRowProduct startCoordinates basis = start)
    (initialSupport : rationalCostSupport tag 0 startCoordinates)
    (closed : ∀ symbol i, tag i + price symbol < limit →
      rationalRowProduct (basis i) (matrices symbol) =
        rationalRowProduct (coefficients symbol i) basis)
    (tagged : ∀ symbol i, tag i + price symbol < limit →
      rationalCostSupport tag (tag i + price symbol) (coefficients symbol i))
    (invisible : ∀ i, rationalAutomataOutput (basis i) final = 0) :
    ∀ word, rationalAutomataWordCost price word < limit →
      rationalAutomataOutput (rationalAutomataRun matrices start word) final = 0 := by
  have step (symbol : Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate) (below : spent + price symbol < limit) :
      rationalRowProduct (rationalRowProduct coordinate basis) (matrices symbol) =
        rationalRowProduct (rationalRowProduct coordinate (coefficients symbol)) basis := by
    rw [rational_row_product_compose, rational_row_product_compose]
    funext column
    unfold rationalRowProduct
    apply congrArg (fun entries : Fin rank → Rat => rationalRowSum entries)
    funext i
    by_cases unavailable : spent < tag i
    · simp [support i unavailable, Rat.zero_mul]
    · have rowBelow : tag i + price symbol < limit := by omega
      have equal := congrFun (closed symbol i rowBelow) column
      exact congrArg (fun value : Rat => coordinate i * value) equal
  have nextSupport (symbol : Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate) (below : spent + price symbol < limit) :
      rationalCostSupport tag (spent + price symbol)
        (rationalRowProduct coordinate (coefficients symbol)) := by
    intro j tooHigh
    unfold rationalRowProduct
    have terms : (fun i => coordinate i * coefficients symbol i j) = (fun _ => 0) := by
      funext i
      by_cases unavailable : spent < tag i
      · simp [support i unavailable, Rat.zero_mul]
      · have rowBelow : tag i + price symbol < limit := by omega
        have exceeds : tag i + price symbol < tag j := by omega
        simp [tagged symbol i rowBelow j exceeds, Rat.mul_zero]
    rw [terms, rat_rows_zero]
  have output (coordinate : Fin rank → Rat) :
      rationalAutomataOutput (rationalRowProduct coordinate basis) final = 0 := by
    unfold rationalAutomataOutput
    rw [rational_row_product_compose]
    change rationalRowSum (fun i => coordinate i * rationalAutomataOutput (basis i) final) = 0
    simp [invisible, Rat.mul_zero, rat_rows_zero]
  have loop (word : List Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate)
      (budget : spent + rationalAutomataWordCost price word < limit) :
      rationalAutomataOutput (rationalAutomataRun matrices (rationalRowProduct coordinate basis) word) final = 0 := by
    induction word generalizing coordinate spent with
    | nil => exact output coordinate
    | cons symbol rest after =>
      simp only [rationalAutomataRun]
      simp only [rationalAutomataWordCost] at budget
      have below : spent + price symbol < limit := by omega
      rw [step symbol coordinate spent support below]
      exact after _ _ (nextSupport symbol coordinate spent support below) (by omega)
  intro word budget
  rw [← initial]
  exact loop word startCoordinates 0 initialSupport (by simpa using budget)

theorem rational_weighted_automata_minimum_cost {Symbol : Type} {n m rank : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x f : Fin n → Rat) (y g : Fin m → Rat)
    (basis : Fin rank → Fin (n + m) → Rat)
    (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (startCoordinates : Fin rank → Rat)
    (price : Symbol → Nat) (tag : Fin rank → Nat) (witness : List Symbol)
    (initial : 0 < rationalAutomataWordCost price witness →
      rationalRowProduct startCoordinates basis = rationalPairRow x (fun i => -y i))
    (initialSupport : rationalCostSupport tag 0 startCoordinates)
    (closed : ∀ symbol i, tag i + price symbol < rationalAutomataWordCost price witness →
      rationalRowProduct (basis i) (rationalPairMatrix (left symbol) (right symbol)) =
        rationalRowProduct (coefficients symbol i) basis)
    (tagged : ∀ symbol i, tag i + price symbol < rationalAutomataWordCost price witness →
      rationalCostSupport tag (tag i + price symbol) (coefficients symbol i))
    (invisible : ∀ i, rationalAutomataOutput (basis i) (rationalPairRow f g) = 0)
    (distinguishes : rationalAutomataOutput (rationalAutomataRun left x witness) f ≠
      rationalAutomataOutput (rationalAutomataRun right y witness) g) :
    (rationalAutomataOutput (rationalAutomataRun left x witness) f ≠
      rationalAutomataOutput (rationalAutomataRun right y witness) g) ∧
    ∀ word, rationalAutomataOutput (rationalAutomataRun left x word) f ≠
      rationalAutomataOutput (rationalAutomataRun right y word) g →
      rationalAutomataWordCost price witness ≤ rationalAutomataWordCost price word := by
  refine ⟨distinguishes, ?_⟩
  intro word different
  apply Nat.le_of_not_gt
  intro cheaper
  have positive : 0 < rationalAutomataWordCost price witness := by omega
  have seen := rational_automata_cost_span_sound
    (fun symbol => rationalPairMatrix (left symbol) (right symbol))
    basis coefficients (rationalPairRow x (fun i => -y i)) (rationalPairRow f g)
    startCoordinates price tag (rationalAutomataWordCost price witness)
    (initial positive) initialSupport closed tagged invisible word cheaper
  rw [rational_automata_signed_block_output] at seen
  let other := rationalAutomataOutput (rationalAutomataRun right y word) g
  change rationalAutomataOutput (rationalAutomataRun left x word) f + -other = 0 at seen
  have moved := congrArg (fun value : Rat => value + other) seen
  exact different (by
    simpa only [Rat.add_assoc, Rat.neg_add_cancel, Rat.add_zero, Rat.zero_add, other] using moved)


structure WeightedWireModel (letters states : Nat) where
  initial : Fin states → Rat
  transitions : Fin letters → Fin states → Fin states → Rat
  final : Fin states → Rat

structure WeightedWireCostCertificate (letters states rank : Nat) where
  digest : String
  word : List (Fin letters)
  cost : Nat
  tags : Fin rank → Nat
  basis : Fin rank → Fin states → Rat
  start : Fin rank → Rat
  closure : Fin letters → Fin rank → Fin rank → Rat

def weightedWireQuote (value : String) : String := "\"" ++ value ++ "\""

def weightedWireArray (entries : List String) : String :=
  "[" ++ ",".intercalate entries ++ "]"

def weightedWireRow {n : Nat} (row : Fin n → Rat) : String :=
  weightedWireArray (List.ofFn (fun i => weightedWireQuote (toString (row i))))

def weightedWireMatrix {n m : Nat} (matrix : Fin n → Fin m → Rat) : String :=
  weightedWireArray (List.ofFn (fun i => weightedWireRow (matrix i)))

def weightedWireModelJson {letters n : Nat} (model : WeightedWireModel letters n) : String :=
  "{\"initial\":" ++ weightedWireRow model.initial ++
    ",\"transitions\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireMatrix (model.transitions a))) ++
    ",\"final\":" ++ weightedWireRow model.final ++ "}"

def weightedWireQueryJson {letters l r : Nat} (alphabet : Fin letters → String)
    (left : WeightedWireModel letters l) (right : WeightedWireModel letters r)
    (prices : Fin letters → Nat) : String :=
  "{\"schema_version\":\"truth-harness.weighted-automata-equivalence.v0\",\"alphabet\":" ++
    weightedWireArray (List.ofFn (fun a => weightedWireQuote (alphabet a))) ++
    ",\"left\":" ++ weightedWireModelJson left ++ ",\"right\":" ++ weightedWireModelJson right ++
    ",\"letter_costs\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireQuote (toString (prices a)))) ++ "}\n"

def weightedWireCertificateJson {letters n rank : Nat} (alphabet : Fin letters → String)
    (prices : Fin letters → Nat) (certificate : WeightedWireCostCertificate letters n rank) : String :=
  "{\"schema_version\":\"truth-harness.weighted-automata-equivalence-certificate.v0\",\"query_sha256\":" ++
    weightedWireQuote certificate.digest ++ ",\"kind\":\"cost-word\",\"word\":" ++
    weightedWireArray (certificate.word.map (fun a => weightedWireQuote (alphabet a))) ++
    ",\"cost\":" ++ weightedWireQuote (toString certificate.cost) ++ ",\"tags\":" ++
    weightedWireArray (List.ofFn (fun i => weightedWireQuote (toString (certificate.tags i)))) ++
    ",\"basis\":" ++ weightedWireMatrix certificate.basis ++ ",\"initial_coordinates\":" ++ weightedWireRow certificate.start ++
    ",\"transition_coordinates\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireArray
      (List.ofFn (fun i => if certificate.tags i + prices a < certificate.cost then
        weightedWireRow (certificate.closure a i) else "null")))) ++ "}\n"

def weightedWireValue {letters n : Nat} (model : WeightedWireModel letters n) (word : List (Fin letters)) : Rat :=
  rationalAutomataOutput (rationalAutomataRun model.transitions model.initial word) model.final


def rationalExpressionSymbolJson {letters : Nat} (alphabet : Fin letters → String) :
    RationalWordExpression (Fin letters) → String
  | .scalar value => "{\"op\":\"scalar\",\"value\":" ++ weightedWireQuote (toString value) ++ "}"
  | .letter letter weight => "{\"op\":\"letter\",\"symbol\":" ++ weightedWireQuote (alphabet letter) ++
      ",\"weight\":" ++ weightedWireQuote (toString weight) ++ "}"
  | .add x y => "{\"op\":\"add\",\"terms\":" ++ weightedWireArray
      [rationalExpressionSymbolJson alphabet x, rationalExpressionSymbolJson alphabet y] ++ "}"
  | .concat x y => "{\"op\":\"concat\",\"factors\":" ++ weightedWireArray
      [rationalExpressionSymbolJson alphabet x, rationalExpressionSymbolJson alphabet y] ++ "}"
  | .star body => "{\"op\":\"star\",\"body\":" ++ rationalExpressionSymbolJson alphabet body ++ "}"

def rationalExpressionQueryJson {letters : Nat} (alphabet : Fin letters → String)
    (left right : RationalWordExpression (Fin letters)) : String :=
  "{\"schema_version\":\"truth-harness.weighted-word-expression.v0\",\"alphabet\":" ++
    weightedWireArray (List.ofFn (fun a => weightedWireQuote (alphabet a))) ++
    ",\"left\":" ++ rationalExpressionSymbolJson alphabet left ++
    ",\"right\":" ++ rationalExpressionSymbolJson alphabet right ++ "}\n"

def wireExpressionAlphabet (a : Fin 1) : String := ((["a"] : List String)[a.val]?.getD "")
def wireExpressionInput : String := "{\"schema_version\":\"truth-harness.weighted-word-expression.v0\",\"alphabet\":[\"a\"],\"left\":{\"op\":\"star\",\"body\":{\"op\":\"letter\",\"symbol\":\"a\",\"weight\":\"-2/3\"}},\"right\":{\"op\":\"add\",\"terms\":[{\"op\":\"scalar\",\"value\":\"1\"},{\"op\":\"concat\",\"factors\":[{\"op\":\"letter\",\"symbol\":\"a\",\"weight\":\"-2/3\"},{\"op\":\"star\",\"body\":{\"op\":\"letter\",\"symbol\":\"a\",\"weight\":\"-2/3\"}}]}]}}\n"

private def wireExpressionLeftModel : RationalWordModel (Fin 1) 3 := (rationalStarModel (rationalLetterModel (0 : Fin 1) ((-2 : Rat) / 3)))
private def wireExpressionRightModel : RationalWordModel (Fin 1) 6 := (rationalSumModel (rationalScalarModel (Fin 1) (1 : Rat)) (rationalProductModel (rationalLetterModel (0 : Fin 1) ((-2 : Rat) / 3)) (rationalStarModel (rationalLetterModel (0 : Fin 1) ((-2 : Rat) / 3)))))
private def wireExpressionLeft : RationalWordExpression (Fin 1) := (.star (.letter (0 : Fin 1) ((-2 : Rat) / 3)))
private def wireExpressionRight : RationalWordExpression (Fin 1) := (.add (.scalar (1 : Rat)) (.concat (.letter (0 : Fin 1) ((-2 : Rat) / 3)) (.star (.letter (0 : Fin 1) ((-2 : Rat) / 3)))))
private def wireExpressionLeftPacked : Sigma (RationalWordModel (Fin 1)) := ⟨3, wireExpressionLeftModel⟩
private def wireExpressionRightPacked : Sigma (RationalWordModel (Fin 1)) := ⟨6, wireExpressionRightModel⟩
private def wireExpressionBasis : Fin 3 → Fin 9 → Rat := fun i j => ((([[((-2 : Rat) / 3), (0 : Rat), (1 : Rat), (-1 : Rat), ((2 : Rat) / 3), (0 : Rat), (0 : Rat), (0 : Rat), (0 : Rat)], [((4 : Rat) / 9), ((-2 : Rat) / 3), (0 : Rat), (0 : Rat), (0 : Rat), ((2 : Rat) / 3), ((-4 : Rat) / 9), (0 : Rat), ((2 : Rat) / 3)], [((-8 : Rat) / 27), ((4 : Rat) / 9), (0 : Rat), (0 : Rat), (0 : Rat), (0 : Rat), ((8 : Rat) / 27), ((-4 : Rat) / 9), (0 : Rat)]] : List (List Rat))[i.val]?.getD [])[j.val]?.getD 0)
private def wireExpressionInitial : Fin 3 → Rat := fun i => (([(1 : Rat), (0 : Rat), (0 : Rat)] : List Rat)[i.val]?.getD 0)
private def wireExpressionClosure : Fin 1 → Fin 3 → Fin 3 → Rat := fun a i j => (((([[[(0 : Rat), (1 : Rat), (0 : Rat)], [(0 : Rat), (0 : Rat), (1 : Rat)], [(0 : Rat), (0 : Rat), ((-2 : Rat) / 3)]]] : List (List (List Rat)))[a.val]?.getD [])[i.val]?.getD [])[j.val]?.getD 0)

set_option maxRecDepth 8192 in
set_option maxHeartbeats 4000000 in
theorem weighted_wire_expression_equivalent :
    ∃ (left right : RationalWordExpression (Fin 1)),
      rationalExpressionQueryJson wireExpressionAlphabet left right = wireExpressionInput ∧
      ∀ word, rationalExpressionCoefficient left word = rationalExpressionCoefficient right word := by
  have properStar0 : rationalModelCoefficient (rationalLetterModel (0 : Fin 1) ((-2 : Rat) / 3)) [] = 0 := by decide +kernel
  have preparedLeft : rationalCompileWordExpression wireExpressionLeft = some wireExpressionLeftPacked := by
    simp [rationalCompileWordExpression, properStar0, wireExpressionLeft, wireExpressionLeftPacked, wireExpressionLeftModel]
  have preparedRight : rationalCompileWordExpression wireExpressionRight = some wireExpressionRightPacked := by
    simp [rationalCompileWordExpression, properStar0, wireExpressionRight, wireExpressionRightPacked, wireExpressionRightModel]
  let left := wireExpressionLeftModel
  let right := wireExpressionRightModel
  have initPoints : ∀ j, rationalRowProduct wireExpressionInitial wireExpressionBasis j =
      rationalPairRow left.initial (fun i => -right.initial i) j := by decide +kernel
  have closePoints : ∀ a i j,
      rationalRowProduct (wireExpressionBasis i) (rationalPairMatrix (left.matrices a) (right.matrices a)) j =
        rationalRowProduct (wireExpressionClosure a i) wireExpressionBasis j := by decide +kernel
  have invisible : ∀ i, rationalAutomataOutput (wireExpressionBasis i) (rationalPairRow left.final right.final) = 0 := by
    decide +kernel
  have equalWord := rational_weighted_automata_equivalent left.matrices right.matrices left.initial left.final
    right.initial right.final wireExpressionBasis wireExpressionClosure wireExpressionInitial
    (funext initPoints) (fun a i => funext (closePoints a i)) invisible
  refine ⟨wireExpressionLeft, wireExpressionRight, by decide +kernel, ?_⟩
  intro word
  rw [← rational_word_compiler_sound wireExpressionLeft _ preparedLeft word,
    ← rational_word_compiler_sound wireExpressionRight _ preparedRight word]
  exact equalWord word
