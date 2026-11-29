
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
