
private theorem rational_convolution_prefix {Symbol : Type}
    (F G : List Symbol → Rat) (pre seen word : List Symbol) :
    rationalSplitConvolution (fun suffix => F (pre ++ suffix)) G seen word =
      rationalSplitConvolution F G (pre ++ seen) word := by
  induction word generalizing seen with
  | nil => rfl
  | cons a rest previous =>
    simp only [rationalSplitConvolution, previous, List.append_assoc]

private theorem rational_convolution_head {Symbol : Type}
    (F G : List Symbol → Rat) (a : Symbol) (word : List Symbol) :
    rationalSplitConvolution F G [] (a :: word) =
      F [] * G (a :: word) + rationalSplitConvolution (fun tail => F (a :: tail)) G [] word := by
  simp only [rationalSplitConvolution, List.nil_append]
  congr 1
  exact (rational_convolution_prefix F G [a] [] word).symm

private theorem rational_convolution_affine {Symbol : Type}
    (F G H : List Symbol → Rat) (factor : Rat) (pre word : List Symbol) :
    rationalSplitConvolution (fun w => factor * F w + G w) H pre word =
      factor * rationalSplitConvolution F H pre word + rationalSplitConvolution G H pre word := by
  induction word generalizing pre with
  | nil => simp only [rationalSplitConvolution, Rat.add_mul, Rat.mul_assoc]
  | cons a rest previous =>
    simp only [rationalSplitConvolution, previous, Rat.add_mul, Rat.mul_add, Rat.mul_assoc]
    ac_rfl

private theorem rational_convolution_assoc {Symbol : Type}
    (F G H : List Symbol → Rat) (word : List Symbol) :
    rationalSplitConvolution (fun pre => rationalSplitConvolution F G [] pre) H [] word =
      rationalSplitConvolution F (fun tail => rationalSplitConvolution G H [] tail) [] word := by
  induction word generalizing F G H with
  | nil => simp only [rationalSplitConvolution, Rat.mul_assoc]
  | cons a rest previous =>
    rw [rational_convolution_head (fun pre => rationalSplitConvolution F G [] pre) H,
      rational_convolution_head F (fun tail => rationalSplitConvolution G H [] tail),
      rational_convolution_head G H]
    have derivative : (fun pre => rationalSplitConvolution F G [] (a :: pre)) =
        (fun pre => F [] * G (a :: pre) + rationalSplitConvolution (fun w => F (a :: w)) G [] pre) := by
      funext pre
      exact rational_convolution_head F G a pre
    rw [derivative, rational_convolution_affine, previous (fun w => F (a :: w)) G H]
    simp only [rationalSplitConvolution, Rat.mul_add, Rat.mul_assoc, Rat.add_assoc]

private theorem rational_right_delta {Symbol : Type} (F : List Symbol → Rat) (pre word : List Symbol) :
    rationalSplitConvolution F rationalDelta pre word = F (pre ++ word) := by
  induction word generalizing pre with
  | nil => simp [rationalSplitConvolution, rationalDelta, Rat.mul_one]
  | cons a rest previous =>
    simp [rationalSplitConvolution, rationalDelta, Rat.mul_zero, Rat.zero_add, previous, List.append_assoc]

theorem rational_automata_left_inverse {Symbol : Type} {n : Nat}
    (model : RationalWordModel Symbol n) (nonzero : rationalModelCoefficient model [] ≠ 0) :
    ∀ word, rationalSplitConvolution (rationalModelCoefficient (rationalInverseModel model))
      (rationalModelCoefficient model) [] word = rationalDelta word := by
  let inverse := rationalInverseModel model
  let F := rationalModelCoefficient model
  let G := rationalModelCoefficient inverse
  have rightF : (fun word => rationalSplitConvolution F G [] word) = rationalDelta :=
    funext (rational_automata_right_inverse model nonzero)
  have nonzeroG : G [] ≠ 0 := by
    intro zero
    have fact := congrFun rightF []
    change F [] * G [] = 1 at fact
    rw [zero, Rat.mul_zero] at fact
    exact (by decide : (0 : Rat) ≠ 1) fact
  let H := rationalModelCoefficient (rationalInverseModel inverse)
  have rightG : (fun word => rationalSplitConvolution G H [] word) = rationalDelta :=
    funext (rational_automata_right_inverse inverse nonzeroG)
  have same : F = H := by
    funext word
    calc
      F word = rationalSplitConvolution F rationalDelta [] word :=
        (rational_right_delta F [] word).symm
      _ = rationalSplitConvolution F (fun tail => rationalSplitConvolution G H [] tail) [] word := by rw [rightG]
      _ = rationalSplitConvolution (fun pre => rationalSplitConvolution F G [] pre) H [] word :=
        (rational_convolution_assoc F G H word).symm
      _ = H word := by rw [rightF, rational_delta_convolution]
  intro word
  change rationalSplitConvolution G F [] word = rationalDelta word
  rw [same]
  exact congrFun rightG word
