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

def weightedWireAlphabet (a : Fin 3) : String := ((["x", "y", "z"] : List String)[a.val]?.getD "")
def weightedWireInput : String := "{\"schema_version\":\"truth-harness.weighted-automata-equivalence.v0\",\"alphabet\":[\"x\",\"y\",\"z\"],\"left\":{\"initial\":[\"1\",\"1\",\"0\"],\"transitions\":[[[\"1/2\",\"1/2\",\"1\"],[\"1/2\",\"1/2\",\"0\"],[\"0\",\"0\",\"1\"]],[[\"1/7\",\"1/7\",\"0\"],[\"1/7\",\"1/7\",\"0\"],[\"2/5\",\"0\",\"0\"]],[[\"0\",\"0\",\"1\"],[\"1\",\"0\",\"0\"],[\"0\",\"0\",\"0\"]]],\"final\":[\"1\",\"-1\",\"0\"]},\"right\":{\"initial\":[\"1\"],\"transitions\":[[[\"1\"]],[[\"1\"]],[[\"1\"]]],\"final\":[\"0\"]},\"letter_costs\":[\"0\",\"3\",\"7\"]}\n"
def weightedWireWitness : String := "{\"schema_version\":\"truth-harness.weighted-automata-equivalence-certificate.v0\",\"query_sha256\":\"f46b5ac4efcaa9742b1f46c012d19bd7f043c2018fefd34256a39f224155d352\",\"kind\":\"cost-word\",\"word\":[\"x\",\"y\"],\"cost\":\"3\",\"tags\":[\"0\",\"0\"],\"basis\":[[\"1\",\"1\",\"0\",\"-1\"],[\"1\",\"1\",\"1\",\"-1\"]],\"initial_coordinates\":[\"1\",\"0\"],\"transition_coordinates\":[[[\"0\",\"1\"],[\"-1\",\"2\"]],[null,null],[null,null]]}\n"
def weightedWireClaim : Nat := 3
def weightedWireLeftValue : Rat := ((2 : Rat) / 5)
def weightedWireRightValue : Rat := (0 : Rat)

private def weightedWirePrices (a : Fin 3) : Nat := (([0, 3, 7] : List Nat)[a.val]?.getD 0)
private def weightedWireLeft : WeightedWireModel 3 3 :=
  ⟨fun i => (([(1 : Rat), (1 : Rat), (0 : Rat)] : List Rat)[i.val]?.getD 0), fun a i j => (((([[[((1 : Rat) / 2), ((1 : Rat) / 2), (1 : Rat)], [((1 : Rat) / 2), ((1 : Rat) / 2), (0 : Rat)], [(0 : Rat), (0 : Rat), (1 : Rat)]], [[((1 : Rat) / 7), ((1 : Rat) / 7), (0 : Rat)], [((1 : Rat) / 7), ((1 : Rat) / 7), (0 : Rat)], [((2 : Rat) / 5), (0 : Rat), (0 : Rat)]], [[(0 : Rat), (0 : Rat), (1 : Rat)], [(1 : Rat), (0 : Rat), (0 : Rat)], [(0 : Rat), (0 : Rat), (0 : Rat)]]] : List (List (List Rat)))[a.val]?.getD [])[i.val]?.getD [])[j.val]?.getD 0), fun i => (([(1 : Rat), (-1 : Rat), (0 : Rat)] : List Rat)[i.val]?.getD 0)⟩
private def weightedWireRight : WeightedWireModel 3 1 :=
  ⟨fun i => (([(1 : Rat)] : List Rat)[i.val]?.getD 0), fun a i j => (((([[[(1 : Rat)]], [[(1 : Rat)]], [[(1 : Rat)]]] : List (List (List Rat)))[a.val]?.getD [])[i.val]?.getD [])[j.val]?.getD 0), fun i => (([(0 : Rat)] : List Rat)[i.val]?.getD 0)⟩
private def weightedWirePacket : WeightedWireCostCertificate 3 4 2 :=
  ⟨"f46b5ac4efcaa9742b1f46c012d19bd7f043c2018fefd34256a39f224155d352", [⟨0, by decide⟩, ⟨1, by decide⟩], 3,
    fun i => (([0, 0] : List Nat)[i.val]?.getD 0), fun i j => ((([[(1 : Rat), (1 : Rat), (0 : Rat), (-1 : Rat)], [(1 : Rat), (1 : Rat), (1 : Rat), (-1 : Rat)]] : List (List Rat))[i.val]?.getD [])[j.val]?.getD 0), fun i => (([(1 : Rat), (0 : Rat)] : List Rat)[i.val]?.getD 0), fun a i j => (((([[[(0 : Rat), (1 : Rat)], [(-1 : Rat), (2 : Rat)]], [[(0 : Rat), (0 : Rat)], [(0 : Rat), (0 : Rat)]], [[(0 : Rat), (0 : Rat)], [(0 : Rat), (0 : Rat)]]] : List (List (List Rat)))[a.val]?.getD [])[i.val]?.getD [])[j.val]?.getD 0)⟩

set_option maxRecDepth 8192 in
set_option maxHeartbeats 1000000 in
theorem weighted_wire_minimum_cost :
    ∃ (left : WeightedWireModel 3 3)
      (right : WeightedWireModel 3 1) (prices : Fin 3 → Nat)
      (certificate : WeightedWireCostCertificate 3 4 2),
      weightedWireQueryJson weightedWireAlphabet left right prices = weightedWireInput ∧
      weightedWireCertificateJson weightedWireAlphabet prices certificate = weightedWireWitness ∧
      rationalAutomataWordCost prices certificate.word = certificate.cost ∧ certificate.cost = weightedWireClaim ∧
      weightedWireValue left certificate.word = weightedWireLeftValue ∧
      weightedWireValue right certificate.word = weightedWireRightValue ∧
      weightedWireValue left certificate.word ≠ weightedWireValue right certificate.word ∧
      ∀ word, weightedWireValue left word ≠ weightedWireValue right word →
        certificate.cost ≤ rationalAutomataWordCost prices word := by
  let left := weightedWireLeft
  let right := weightedWireRight
  let price := weightedWirePrices
  let data := weightedWirePacket
  have wordCost : rationalAutomataWordCost price data.word = data.cost := by decide +kernel
  have startPoints : ∀ j, 0 < rationalAutomataWordCost price data.word →
      rationalRowProduct data.start data.basis j = rationalPairRow left.initial (fun i => -right.initial i) j := by
    decide +kernel
  have stepPoints : ∀ a i j, data.tags i + price a < rationalAutomataWordCost price data.word →
      rationalRowProduct (data.basis i) (rationalPairMatrix (left.transitions a) (right.transitions a)) j =
        rationalRowProduct (data.closure a i) data.basis j := by
    decide +kernel
  have startSupport : rationalCostSupport data.tags 0 data.start := by
    unfold rationalCostSupport
    decide +kernel
  have stepSupport : ∀ a i, data.tags i + price a < rationalAutomataWordCost price data.word →
      rationalCostSupport data.tags (data.tags i + price a) (data.closure a i) := by
    unfold rationalCostSupport
    decide +kernel
  have invisible : ∀ i, rationalAutomataOutput (data.basis i) (rationalPairRow left.final right.final) = 0 := by
    decide +kernel
  have difference : weightedWireValue left data.word ≠ weightedWireValue right data.word := by decide +kernel
  have exactOptimum := rational_weighted_automata_minimum_cost left.transitions right.transitions
    left.initial left.final right.initial right.final data.basis data.closure data.start price data.tags data.word
    (fun positive => funext (fun j => startPoints j positive)) startSupport
    (fun a i small => funext (fun j => stepPoints a i j small)) stepSupport invisible difference
  refine ⟨left, right, price, data, by decide +kernel, by decide +kernel, wordCost,
    by decide +kernel, by decide +kernel, by decide +kernel, difference, ?_⟩
  intro word distinct
  rw [← wordCost]
  exact exactOptimum.2 word distinct
