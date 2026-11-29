
def rationalDelta {Symbol : Type} : List Symbol → Rat
  | [] => 1
  | _ :: _ => 0

def rationalScaleModel {Symbol : Type} {n : Nat} (value : Rat) (model : RationalWordModel Symbol n) :
    RationalWordModel Symbol n :=
  ⟨rationalScaleRow value model.initial, model.matrices, model.final⟩

def rationalInverseModel {Symbol : Type} {n : Nat} (model : RationalWordModel Symbol n) :
    RationalWordModel Symbol (1 + n + 1) :=
  let inverse := (rationalModelCoefficient model [])⁻¹
  rationalScaleModel inverse (rationalStarModel
    (rationalSumModel (rationalScalarModel Symbol 1) (rationalScaleModel (-inverse) model)))

theorem rational_automata_right_inverse {Symbol : Type} {n : Nat}
    (model : RationalWordModel Symbol n) (nonzero : rationalModelCoefficient model [] ≠ 0) :
    ∀ word, rationalSplitConvolution (rationalModelCoefficient model)
      (rationalModelCoefficient (rationalInverseModel model)) [] word = rationalDelta word := by
  sorry
