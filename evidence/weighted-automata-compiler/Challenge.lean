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
  sorry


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
  sorry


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

theorem rational_word_compiler_sound {Symbol : Type} [DecidableEq Symbol]
    (expression : RationalWordExpression Symbol) (compiled : Sigma (RationalWordModel Symbol))
    (checked : rationalCompileWordExpression expression = some compiled) :
    ∀ word, rationalModelCoefficient compiled.2 word = rationalExpressionCoefficient expression word := by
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

set_option maxRecDepth 8192 in
set_option maxHeartbeats 4000000 in
theorem weighted_wire_expression_equivalent :
    ∃ (left right : RationalWordExpression (Fin 1)),
      rationalExpressionQueryJson wireExpressionAlphabet left right = wireExpressionInput ∧
      ∀ word, rationalExpressionCoefficient left word = rationalExpressionCoefficient right word := by
  sorry
