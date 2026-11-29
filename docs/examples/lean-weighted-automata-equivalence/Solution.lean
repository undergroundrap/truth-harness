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
