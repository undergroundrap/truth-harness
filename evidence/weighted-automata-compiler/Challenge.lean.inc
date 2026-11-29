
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
