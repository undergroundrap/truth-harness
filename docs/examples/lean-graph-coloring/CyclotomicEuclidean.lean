import Mathlib.Algebra.Polynomial.CoeffList
import Mathlib.RingTheory.Polynomial.Cyclotomic.Expand
import Mathlib.Tactic.NormNum
import Mathlib.Tactic.Ring
import CyclotomicResidues

noncomputable section

namespace TruthHarness.Cyclotomic

open Polynomial

private theorem int_eval_coefficients (base : Int) (cs : List Int) :
    (ofCoeffList cs).eval base = evaluate base cs := by
  induction cs with
  | nil => simp [evaluate]
  | cons coefficient tail ih =>
    simp [ofCoeffList_cons, evaluate, ih]

private theorem polynomial_difference (left right : List Int) :
    ofCoeffList (difference left right) = ofCoeffList left - ofCoeffList right := by
  apply Polynomial.funext
  intro base
  simp [int_eval_coefficients, evaluate_difference]

theorem coefficient_poly_42 : ofCoeffList phi42 = cyclotomic 42 Int := by
  apply mul_right_cancel₀ (cyclotomic_ne_zero 6 Int)
  have h := cyclotomic_expand_eq_cyclotomic_mul (n := 6) Nat.prime_seven (by decide) Int
  change expand Int 7 (cyclotomic 6 Int) = cyclotomic 42 Int * cyclotomic 6 Int at h
  rw [← h, cyclotomic_six]
  simp only [phi42, ofCoeffList_cons, ofCoeffList_nil, map_add, map_sub, map_pow, map_one, map_zero, map_neg,
    expand_X]
  ring

private theorem inverse_poly_42 : (X : Int[X]) * ofCoeffList inverse42 = 1 - ofCoeffList phi42 := by
  simp only [inverse42, phi42, ofCoeffList_cons, ofCoeffList_nil, map_zero, map_one, map_neg]
  ring

private def numerator (cs : List Int) (denominator : Int) : Int[X] :=
  ofCoeffList cs * (ofCoeffList cs).comp (ofCoeffList inverse42) -
    C (denominator * denominator)

private theorem polynomial_form {cs : List Int} {denominator : Int} :
    unitModuloPhi42 cs denominator ↔ ofCoeffList phi42 ∣ numerator cs denominator := by
  constructor
  · rintro ⟨coefficients, equality⟩
    refine ⟨ofCoeffList coefficients, Polynomial.funext ?_⟩
    intro base
    simpa [numerator, eval_comp, int_eval_coefficients] using equality base
  · rintro ⟨quotient, equality⟩
    refine ⟨quotient.coeffList.reverse, ?_⟩
    intro base
    have evaluated := congrArg (Polynomial.eval base) equality
    rw [← int_eval_coefficients base quotient.coeffList.reverse, ofCoeffList_reverse_coeffList]
    simpa [numerator, eval_comp, int_eval_coefficients] using evaluated

private theorem conjugate_polynomial (z : ℂ) (cs : List Int) :
    star (aeval z (ofCoeffList cs)) = aeval (star z) (ofCoeffList cs) := by
  induction cs with
  | nil => simp
  | cons h tail ih =>
    simp [ofCoeffList_cons, ih, star_mul, mul_comm]

private theorem root_polynomials {z : ℂ} (root : IsPrimitiveRoot z 42) :
    aeval z (ofCoeffList phi42) = 0 ∧ aeval z (ofCoeffList inverse42) = star z := by
  have minpolyEq := cyclotomic_eq_minpoly root (by decide : 0 < 42)
  have phiZero : aeval z (ofCoeffList phi42) = 0 := by
    rw [coefficient_poly_42, minpolyEq]
    exact minpoly.aeval ℤ z
  refine ⟨phiZero, ?_⟩
  have zNorm := root.norm'_eq_one (by decide)
  have nz : z ≠ 0 := by
    intro zero
    simp [zero] at zNorm
  apply mul_left_cancel₀ nz
  have left := congrArg (aeval z) inverse_poly_42
  have normOne : z * star z = 1 := by
    simpa [zNorm] using Complex.mul_conj' z
  rw [normOne]
  simpa [phiZero] using left

private theorem eval_numerator {z : ℂ} (root : IsPrimitiveRoot z 42) (cs : List Int) (denom : Int) :
    aeval z (numerator cs denom) =
      aeval z (ofCoeffList cs) * star (aeval z (ofCoeffList cs)) - (denom : ℂ) * (denom : ℂ) := by
  have composed : aeval z ((ofCoeffList cs).comp (ofCoeffList inverse42)) =
      aeval (aeval z (ofCoeffList inverse42)) (ofCoeffList cs) := by
    simp only [aeval_def, eval₂_comp]
  rw [numerator, map_sub, map_mul, composed, (root_polynomials root).2, ← conjugate_polynomial]
  simp

theorem unit_iff_complex_norm {z : ℂ} (root : IsPrimitiveRoot z 42) (cs : List Int)
    (denom : Int) :
    unitModuloPhi42 cs denom ↔ ‖aeval z (ofCoeffList cs)‖ ^ 2 = (denom : ℝ) ^ 2 := by
  rw [polynomial_form, coefficient_poly_42, cyclotomic_eq_minpoly root (by decide : 0 < 42),
    ← minpoly.isIntegrallyClosed_dvd_iff (root.isIntegral (by decide : 0 < 42)),
    eval_numerator root, sub_eq_zero]
  have eqn := Complex.mul_conj' (aeval z (ofCoeffList cs))
  rw [show aeval z (ofCoeffList cs) * star (aeval z (ofCoeffList cs)) = _ from eqn]
  constructor
  · intro h
    have re := congrArg Complex.re h
    simpa [pow_two] using re
  · intro h
    have coh := congrArg Complex.ofReal h
    simpa [pow_two] using coh

def point (z : ℂ) (denom : Int) (cs : List Int) : ℂ :=
  aeval z (ofCoeffList cs) / (denom : ℂ)

theorem exact_unit_distance {z : ℂ} (root : IsPrimitiveRoot z 42) (left right : List Int)
    {denom : Int} (positive : 0 < denom) :
    unitModuloPhi42 (difference left right) denom ↔
      dist (point z denom left) (point z denom right) = 1 := by
  rw [unit_iff_complex_norm root, Complex.dist_eq, point, point, ← sub_div,
    ← map_sub, ← polynomial_difference, norm_div]
  have realPositive : 0 < (denom : ℝ) := by exact_mod_cast positive
  rw [show ‖(denom : ℂ)‖ = (denom : ℝ) by simp [abs_of_pos realPositive],
    div_eq_iff (ne_of_gt realPositive), one_mul]
  have nonnegative : 0 ≤ ‖aeval z (ofCoeffList (difference left right))‖ := norm_nonneg _
  exact sq_eq_sq₀ nonnegative realPositive.le

private theorem degree_twelve_bound {cs : List Int} (width : cs.length = 12) :
    (ofCoeffList cs).natDegree ≤ 11 := by
  rw [natDegree_le_iff_coeff_eq_zero]
  intro n greater
  have absent : cs.length ≤ n := by omega
  simp [List.getD, List.getElem?_eq_none absent]

theorem point_injective_of_length {z : ℂ} (root : IsPrimitiveRoot z 42) {denom : Int}
    (nonzero : denom ≠ 0) {left right : List Int} (leftWidth : left.length = 12)
    (rightWidth : right.length = 12) (equal : point z denom left = point z denom right) :
    left = right := by
  have nz : (denom : ℂ) ≠ 0 := by exact_mod_cast nonzero
  have sameEval : aeval z (ofCoeffList left) = aeval z (ofCoeffList right) := by
    simpa [point, div_mul_cancel₀ _ nz] using congrArg (· * (denom : ℂ)) equal
  have vanish : aeval z (ofCoeffList left - ofCoeffList right) = 0 := by
    simp [sameEval]
  have divides := minpoly.isIntegrallyClosed_dvd (root.isIntegral (by decide : 0 < 42)) vanish
  rw [← cyclotomic_eq_minpoly root (by decide : 0 < 42)] at divides
  have small := natDegree_sub_le_of_le (degree_twelve_bound leftWidth) (degree_twelve_bound rightWidth)
  have cyclotomicDegree : (cyclotomic 42 Int).natDegree = 12 := by
    rw [natDegree_cyclotomic]
    decide
  have differenceZero : ofCoeffList left - ofCoeffList right = 0 := by
    apply Classical.byContradiction
    intro notZero
    have degreeBound := natDegree_le_of_dvd divides notZero
    omega
  have samePolynomial := sub_eq_zero.mp differenceZero
  apply List.ext_getElem (leftWidth.trans rightWidth.symm)
  intro n leftIn rightIn
  have coeff := congrArg (fun p : Int[X] => p.coeff n) samePolynomial
  simp only [coeff_ofCoeffList] at coeff
  rw [← List.getElem_eq_getD (h := leftIn) 0, ← List.getElem_eq_getD (h := rightIn) 0] at coeff
  exact coeff

theorem primitive_root_42 : IsPrimitiveRoot (Complex.exp (2 * Real.pi * Complex.I / 42)) 42 := by
  simpa using Complex.isPrimitiveRoot_exp 42 (by decide)

theorem exact_euclidean_model (left right : List Int) {denom : Int} (positive : 0 < denom) :
    let z := Complex.exp (2 * Real.pi * Complex.I / 42)
    (unitModuloPhi42 (difference left right) denom ↔ dist (point z denom left) (point z denom right) = 1) ∧
    (left.length = 12 → right.length = 12 → point z denom left = point z denom right → left = right) := by
  exact ⟨exact_unit_distance primitive_root_42 left right positive,
    point_injective_of_length primitive_root_42 positive.ne'⟩

def euclideanUnitPair (denom : Int) (points : List (Nat × List Int)) (edge : Nat × Nat) : Prop :=
  let z := Complex.exp (2 * Real.pi * Complex.I / 42)
  edge.1 < edge.2 ∧ ∃ left right,
    (edge.1, left) ∈ points ∧ (edge.2, right) ∈ points ∧
    dist (point z denom left) (point z denom right) = 1

theorem exact_euclidean_edges {denom : Int} (positive : 0 < denom)
    (points : List (Nat × List Int)) (edge : Nat × Nat) :
    exactUnitPair denom points edge ↔ euclideanUnitPair denom points edge := by
  constructor
  · rintro ⟨ordered, left, right, leftPresent, rightPresent, unit⟩
    exact ⟨ordered, left, right, leftPresent, rightPresent,
      (exact_unit_distance primitive_root_42 left right positive).mp unit⟩
  · rintro ⟨ordered, left, right, leftPresent, rightPresent, unit⟩
    exact ⟨ordered, left, right, leftPresent, rightPresent,
      (exact_unit_distance primitive_root_42 left right positive).mpr unit⟩

end TruthHarness.Cyclotomic
