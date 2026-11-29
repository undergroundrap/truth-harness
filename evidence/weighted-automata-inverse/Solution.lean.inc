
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

private theorem rational_star_split {Symbol : Type} (F : List Symbol → Rat) (pre word : List Symbol) :
    rationalSplitConvolution F (rationalStarCoefficient F) pre word =
      match word with
      | [] => F pre
      | _ :: _ => F pre * rationalStarCoefficient F word + rationalStarChunks F pre word := by
  induction word generalizing pre with
  | nil => simp [rationalSplitConvolution, rationalStarCoefficient, Rat.mul_one]
  | cons a rest previous =>
    simp only [rationalSplitConvolution, rationalStarChunks]
    rw [previous]
    cases rest with
    | nil => simp [rationalStarChunks, Rat.add_zero]
    | cons b tail =>
      change F pre * rationalStarCoefficient F (a :: b :: tail) +
        (F (pre ++ [a]) * rationalStarChunks F [] (b :: tail) + rationalStarChunks F (pre ++ [a]) (b :: tail)) =
        F pre * rationalStarCoefficient F (a :: b :: tail) +
          (rationalStarChunks F (pre ++ [a]) (b :: tail) + F (pre ++ [a]) * rationalStarChunks F [] (b :: tail))
      rw [Rat.add_comm (F (pre ++ [a]) * rationalStarChunks F [] (b :: tail))]

private theorem rational_star_geometric {Symbol : Type} (F : List Symbol → Rat) (proper : F [] = 0)
    (word : List Symbol) :
    rationalSplitConvolution F (rationalStarCoefficient F) [] word =
      rationalStarCoefficient F word - rationalDelta word := by
  rw [rational_star_split]
  cases word with
  | nil => simp [rationalStarCoefficient, rationalDelta, proper, Rat.sub_self]
  | cons a rest => simp [rationalStarCoefficient, rationalDelta, proper, Rat.zero_mul, Rat.zero_add, Rat.sub_eq_add_neg, Rat.neg_zero, Rat.add_zero]

private theorem rational_delta_convolution {Symbol : Type} (G : List Symbol → Rat) (word : List Symbol) :
    rationalSplitConvolution rationalDelta G [] word = G word := by
  have afterLeft (w pre : List Symbol) (nonempty : pre ≠ []) :
      rationalSplitConvolution rationalDelta G pre w = 0 := by
    induction w generalizing pre with
    | nil => cases pre <;> simp_all [rationalSplitConvolution, rationalDelta, Rat.zero_mul]
    | cons a rest previous =>
      have next : pre ++ [a] ≠ [] := by simp
      simp only [rationalSplitConvolution, previous (pre ++ [a]) next, Rat.add_zero]
      cases pre <;> simp_all [rationalDelta, Rat.zero_mul]
  cases word with
  | nil => simp [rationalDelta, rationalSplitConvolution, Rat.one_mul]
  | cons a rest => simp [rationalDelta, rationalSplitConvolution, Rat.one_mul,
      afterLeft rest [a] (by simp), Rat.add_zero]

private theorem rational_sub_convolution {Symbol : Type} (F G : List Symbol → Rat) (inverse : Rat)
    (pre word : List Symbol) :
    rationalSplitConvolution (fun w => rationalDelta w - inverse * F w) G pre word =
      rationalSplitConvolution rationalDelta G pre word -
        rationalSplitConvolution F (fun w => inverse * G w) pre word := by
  induction word generalizing pre with
  | nil =>
    simp only [rationalSplitConvolution, Rat.sub_eq_add_neg, Rat.add_mul, Rat.neg_mul,
      Rat.mul_assoc, Rat.mul_comm inverse (F pre)]
  | cons a rest previous =>
    simp only [rationalSplitConvolution]
    rw [previous (pre ++ [a])]
    simp only [Rat.sub_eq_add_neg, Rat.add_mul, Rat.neg_mul,
      Rat.mul_assoc, Rat.mul_comm inverse (F pre), Rat.neg_add]
    ac_rfl

private theorem rational_scaled_model_value {Symbol : Type} {n : Nat}
    (factor : Rat) (model : RationalWordModel Symbol n) (word : List Symbol) :
    rationalModelCoefficient (rationalScaleModel factor model) word =
      factor * rationalModelCoefficient model word := by
  simp [rationalModelCoefficient, rationalScaleModel, rational_run_scale_row, rational_output_scale_row]

theorem rational_automata_right_inverse {Symbol : Type} {n : Nat}
    (model : RationalWordModel Symbol n) (nonzero : rationalModelCoefficient model [] ≠ 0) :
    ∀ word, rationalSplitConvolution (rationalModelCoefficient model)
      (rationalModelCoefficient (rationalInverseModel model)) [] word = rationalDelta word := by
  let F := rationalModelCoefficient model
  let inverse := (F [])⁻¹
  let normalized := rationalSumModel (rationalScalarModel Symbol 1) (rationalScaleModel (-inverse) model)
  let H (word : List Symbol) := rationalDelta word - inverse * F word
  have normalizedValue (word : List Symbol) : rationalModelCoefficient normalized word = H word := by
    unfold normalized
    have sum := rational_automata_sum
      (rationalScalarModel Symbol 1).matrices (rationalScaleModel (-inverse) model).matrices
      (rationalScalarModel Symbol 1).initial (rationalScalarModel Symbol 1).final
      (rationalScaleModel (-inverse) model).initial (rationalScaleModel (-inverse) model).final word
    change rationalModelCoefficient (rationalSumModel (rationalScalarModel Symbol 1)
      (rationalScaleModel (-inverse) model)) word =
      rationalModelCoefficient (rationalScalarModel Symbol 1) word +
        rationalModelCoefficient (rationalScaleModel (-inverse) model) word at sum
    rw [sum, rational_scalar_model_correct, rational_scaled_model_value]
    have delta : (if word = [] then (1 : Rat) else 0) = rationalDelta word := by cases word <;> rfl
    rw [delta]
    simp only [H, F, Rat.sub_eq_add_neg, Rat.neg_mul]
  have properH : H [] = 0 := by
    change 1 - (F [])⁻¹ * F [] = 0
    rw [Rat.inv_mul_cancel _ nonzero, Rat.sub_self]
  have properModel : rationalModelCoefficient normalized [] = 0 := (normalizedValue []).trans properH
  have starValue : rationalModelCoefficient (rationalStarModel normalized) = rationalStarCoefficient H := by
    funext word
    have semantics := rational_automata_proper_star normalized.matrices normalized.initial normalized.final properModel word
    change rationalModelCoefficient (rationalStarModel normalized) word =
      rationalStarCoefficient (rationalModelCoefficient normalized) word at semantics
    rw [funext normalizedValue] at semantics
    exact semantics
  have compiled : rationalModelCoefficient (rationalInverseModel model) =
      (fun word => inverse * rationalStarCoefficient H word) := by
    funext word
    change rationalModelCoefficient (rationalScaleModel inverse (rationalStarModel normalized)) word = _
    rw [rational_scaled_model_value, starValue]
  intro word
  rw [compiled]
  let S := rationalStarCoefficient H
  have fact : rationalSplitConvolution (fun w => rationalDelta w - inverse * F w) S [] word =
      S word - rationalDelta word := rational_star_geometric H properH word
  rw [rational_sub_convolution, rational_delta_convolution] at fact
  simp only [Rat.sub_eq_add_neg] at fact
  have opposite := Rat.add_left_cancel _ fact
  simpa only [Rat.neg_neg] using congrArg (fun value : Rat => -value) opposite
