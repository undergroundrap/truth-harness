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

def rationalPairRow {n m : Nat} (left : Fin n → Rat) (right : Fin m → Rat) : Fin (n + m) → Rat :=
  Fin.addCases left right

def rationalPairMatrix {n m : Nat} (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat) :
    Fin (n + m) → Fin (n + m) → Rat :=
  Fin.addCases
    (fun i => rationalPairRow (left i) (fun _ => 0))
    (fun j => rationalPairRow (fun _ => 0) (right j))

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
  sorry


def rationalAutomataWordCost {Symbol : Type} (price : Symbol → Nat) : List Symbol → Nat
  | [] => 0
  | symbol :: rest => price symbol + rationalAutomataWordCost price rest

def rationalCostSupport {rank : Nat} (tag : Fin rank → Nat) (budget : Nat)
    (coordinate : Fin rank → Rat) : Prop :=
  ∀ i, budget < tag i → coordinate i = 0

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
  sorry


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
  sorry
