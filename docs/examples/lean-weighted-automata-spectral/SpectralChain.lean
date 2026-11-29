import Mathlib.Analysis.Matrix.Normed
import Mathlib.Analysis.Normed.Algebra.Spectrum
import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.LinearAlgebra.Matrix.Charpoly.Eigs
import Mathlib.LinearAlgebra.Basis.VectorSpace
import Mathlib.LinearAlgebra.Charpoly.ToMatrix
import Mathlib.LinearAlgebra.Matrix.Dual
import Mathlib.LinearAlgebra.FiniteDimensional.Basic

open scoped BigOperators Matrix.Norms.Operator NNReal

namespace TruthHarness

theorem bounded_matrix_powers_root_norm {n : Type*} [Fintype n] [DecidableEq n]
    (C : Matrix n n ℂ) (B : ℝ≥0) (bounded : ∀ k : Nat, ∀ i j, ‖(C ^ k) i j‖₊ ≤ B)
    (z : ℂ) (root : C.charpoly.IsRoot z) : ‖z‖ ≤ 1 := by
  have spec := (Matrix.mem_spectrum_iff_isRoot_charpoly (A := C) (r := z)).2 root
  have rows (k : Nat) : ‖C ^ k‖ ≤ ((Fintype.card n : ℝ≥0) * B : ℝ≥0) := by
    rw [Matrix.linfty_opNorm_def]
    exact_mod_cast Finset.sup_le fun i _ => calc
      ∑ j, ‖(C ^ k) i j‖₊ ≤ ∑ _j : n, B := Finset.sum_le_sum fun j _ => bounded k i j
      _ = Fintype.card n • B := by simp
      _ = (Fintype.card n : ℝ≥0) * B := nsmul_eq_mul _ _
  by_contra! tooLarge
  obtain ⟨k, grows⟩ := pow_unbounded_of_one_lt
    ((((Fintype.card n : ℝ≥0) * B : ℝ≥0) : ℝ) * ‖(1 : Matrix n n ℂ)‖) tooLarge
  have powerSpec := spectrum.pow_mem_pow C k spec
  have bound := (spectrum.norm_le_norm_mul_of_mem powerSpec).trans
    (mul_le_mul_of_nonneg_right (rows k) (norm_nonneg _))
  rw [norm_pow] at bound
  exact (not_lt_of_ge bound) grows

private theorem roots_real_sum_le_card (roots : Multiset ℂ)
    (bounded : ∀ z ∈ roots, ‖z‖ ≤ 1) : roots.sum.re ≤ roots.card := by
  induction roots using Multiset.induction_on with
  | empty => simp
  | @cons z roots ih =>
    have a : z.re ≤ 1 := (Complex.re_le_norm _).trans (bounded _ (by simp))
    have b := ih (fun s hs => bounded s (Multiset.mem_cons_of_mem hs))
    simp only [Multiset.sum_cons, Complex.add_re, Multiset.card_cons, Nat.cast_add, Nat.cast_one]
    linarith

theorem matrix_trace_deficit_of_charpoly_factor {n r : Type*}
    [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]
    (C : Matrix n n ℂ) (A : Matrix r r ℂ) (B : ℝ≥0)
    (bounded : ∀ k : Nat, ∀ i j, ‖(C ^ k) i j‖₊ ≤ B) (nonnegative : 0 ≤ C.trace.re)
    (Q : Polynomial ℂ) (factor : C.charpoly = A.charpoly * Q) :
    -A.trace.re ≤ (Fintype.card n : ℝ) - (Fintype.card r : ℝ) := by
  have prodNonzero : A.charpoly * Q ≠ 0 := factor ▸ C.charpoly_monic.ne_zero
  have QNonzero : Q ≠ 0 := by
    intro h
    exact prodNonzero (by simp [h])
  have inC (z : ℂ) (hz : z ∈ Q.roots) : C.charpoly.IsRoot z := by
    have hz' := (Polynomial.mem_roots QNonzero).1 hz
    change Q.eval z = 0 at hz'
    rw [factor]
    change (A.charpoly * Q).eval z = 0
    rw [Polynomial.eval_mul, hz', mul_zero]
  have extraBound := roots_real_sum_le_card Q.roots
    (fun z hz => bounded_matrix_powers_root_norm C B bounded z (inC z hz))
  have traceSum : C.trace.re = A.trace.re + Q.roots.sum.re := by
    rw [Matrix.trace_eq_sum_roots_charpoly, factor, Polynomial.roots_mul prodNonzero,
      Multiset.sum_add, Complex.add_re, ← Matrix.trace_eq_sum_roots_charpoly]
  have degree := Polynomial.natDegree_mul A.charpoly_monic.ne_zero QNonzero
  rw [← factor, Matrix.charpoly_natDegree_eq_dim, Matrix.charpoly_natDegree_eq_dim] at degree
  have card := (IsAlgClosed.splits Q).natDegree_eq_card_roots
  have castDeg : (Fintype.card n : ℝ) = (Fintype.card r : ℝ) + Q.roots.card := by
    exact_mod_cast (degree.trans (congrArg (Fintype.card r + ·) card))
  linarith

end TruthHarness

namespace TruthHarness

open Module

variable {K V W : Type*} [Field K] [AddCommGroup V] [Module K V]
  [AddCommGroup W] [Module K W] [FiniteDimensional K V] [FiniteDimensional K W]

theorem charpoly_restriction_dvd (T : Module.End K V) (S : Submodule K V)
    (stable : ∀ x ∈ S, T x ∈ S) : (T.restrict stable).charpoly ∣ T.charpoly := by
  classical
  obtain ⟨D, hD⟩ := S.exists_isCompl
  let e := Submodule.prodEquivOfIsCompl S D hD
  let U := e.symm.conj T
  let b := Module.Free.chooseBasis K S
  let c := Module.Free.chooseBasis K D
  let M := LinearMap.toMatrix (b.prod c) (b.prod c) U
  have leftAction (x : S) : U (x, 0) = (T.restrict stable x, 0) := by
    change e.symm (T (e (x, 0))) = _
    have embed : e (x, 0) = (x : V) := by simp [e]
    rw [embed]
    exact Submodule.prodEquivOfIsCompl_symm_apply_left S D hD (T.restrict stable x)
  have triangular : M = Matrix.fromBlocks (LinearMap.toMatrix b b (T.restrict stable))
      (M.submatrix Sum.inl Sum.inr) 0 (M.submatrix Sum.inr Sum.inr) := by
    ext i j
    cases i <;> cases j
    · simp [M, LinearMap.toMatrix_apply, leftAction, Basis.prod_repr_inl]
    · rfl
    · simp [M, LinearMap.toMatrix_apply, leftAction, Basis.prod_repr_inr]
    · rfl
  refine ⟨(M.submatrix Sum.inr Sum.inr).charpoly, ?_⟩
  calc
    T.charpoly = U.charpoly := (e.symm.charpoly_conj T).symm
    _ = M.charpoly := (LinearMap.charpoly_toMatrix U (b.prod c)).symm
    _ = (T.restrict stable).charpoly * (M.submatrix Sum.inr Sum.inr).charpoly := by
      conv_lhs => rw [triangular]
      rw [Matrix.charpoly_fromBlocks_zero₂₁, LinearMap.charpoly_toMatrix]

theorem charpoly_dvd_of_injective_intertwiner (A : Module.End K V) (C : Module.End K W)
    (i : V →ₗ[K] W) (injects : Function.Injective i) (acts : C.comp i = i.comp A) : A.charpoly ∣ C.charpoly := by
  let S := LinearMap.range i
  have stable : ∀ x ∈ S, C x ∈ S := by
    rintro _ ⟨v, rfl⟩
    exact ⟨A v, (DFunLike.congr_fun acts v).symm⟩
  let e := LinearEquiv.ofInjective i injects
  have h : e.conj A = C.restrict stable := by
    ext v
    obtain ⟨x, rfl⟩ := e.surjective v
    change ((e (A (e.symm (e x)))) : W) = C ((e x : S) : W)
    rw [e.symm_apply_apply]
    exact (DFunLike.congr_fun acts x).symm
  rw [← e.charpoly_conj A, h]
  exact charpoly_restriction_dvd C S stable

private theorem charpoly_dual (T : Module.End K V) : T.dualMap.charpoly = T.charpoly := by
  classical
  let b := Module.Free.chooseBasis K V
  rw [← LinearMap.charpoly_toMatrix T b, ← LinearMap.charpoly_toMatrix T.dualMap b.dualBasis]
  simp [LinearMap.dualMap_def, LinearMap.toMatrix_transpose, Matrix.charpoly_transpose]

theorem charpoly_dvd_of_surjective_intertwiner (C : Module.End K V) (A : Module.End K W)
    (p : V →ₗ[K] W) (onto : Function.Surjective p) (acts : p.comp C = A.comp p) : A.charpoly ∣ C.charpoly := by
  have dualActs : C.dualMap.comp p.dualMap = p.dualMap.comp A.dualMap := by
    exact congrArg LinearMap.dualMap acts
  simpa only [charpoly_dual] using charpoly_dvd_of_injective_intertwiner A.dualMap C.dualMap p.dualMap
    (LinearMap.dualMap_injective_of_surjective onto) dualActs

theorem charpoly_dvd_of_invariant_quotient (C : Module.End K V) (S : Submodule K V)
    (stable : ∀ x ∈ S, C x ∈ S) (A : Module.End K W) (projection : S →ₗ[K] W)
    (onto : Function.Surjective projection) (commutes : projection.comp (C.restrict stable) = A.comp projection) :
    A.charpoly ∣ C.charpoly :=
  (charpoly_dvd_of_surjective_intertwiner (C.restrict stable) A projection onto commutes).trans
    (charpoly_restriction_dvd C S stable)

end TruthHarness
open scoped BigOperators Matrix Matrix.Norms.Operator NNReal

namespace TruthHarness

private theorem matrix_charpoly_to_standard_map {K n : Type*} [Field K] [Fintype n] [DecidableEq n]
    (M : Matrix n n K) : M.toLin'.charpoly = M.charpoly := by
  have h := LinearMap.charpoly_toMatrix M.toLin' (Pi.basisFun K n)
  change (LinearMap.toMatrix' M.toLin').charpoly = M.toLin'.charpoly at h
  rwa [LinearMap.toMatrix'_toLin', eq_comm] at h

private theorem rational_lifted_trace_real {d : Type*} [Fintype d] (M : Matrix d d ℚ) :
    (M.map (Rat.castHom ℂ)).trace.re = (M.trace : ℝ) := by
  simp [Matrix.trace, Matrix.diag, Matrix.map_apply]

theorem rational_trace_deficit_of_invariant_quotient {n r : Type*}
    [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]
    (C : Matrix n n ℚ) (A : Matrix r r ℚ) (B : ℚ) (nonnegativeBound : 0 ≤ B)
    (bounded : ∀ k : Nat, ∀ i j, |(C ^ k) i j| ≤ B) (nonnegativeTrace : 0 ≤ C.trace)
    (reachable : Submodule ℚ (n → ℚ))
    (stable : ∀ x ∈ reachable, C.transpose.toLin' x ∈ reachable)
    (projection : reachable →ₗ[ℚ] (r → ℚ)) (onto : Function.Surjective projection)
    (commutes : projection.comp (C.transpose.toLin'.restrict stable) = A.transpose.toLin'.comp projection) :
    -A.trace ≤ (Fintype.card n : ℚ) - (Fintype.card r : ℚ) := by
  have h := charpoly_dvd_of_invariant_quotient C.transpose.toLin' reachable stable A.transpose.toLin' projection onto commutes
  rw [matrix_charpoly_to_standard_map, matrix_charpoly_to_standard_map,
    Matrix.charpoly_transpose, Matrix.charpoly_transpose] at h
  obtain ⟨Q, factor⟩ := h
  let ρ := Rat.castHom ℂ
  let bound : ℝ≥0 := ⟨(B : ℝ), by exact_mod_cast nonnegativeBound⟩
  have liftedFactor : (C.map ρ).charpoly = (A.map ρ).charpoly * Q.map ρ := by
    rw [Matrix.charpoly_map, Matrix.charpoly_map, factor, Polynomial.map_mul]
  have liftedPowers (k : Nat) (i j : n) : ‖((C.map ρ) ^ k) i j‖₊ ≤ bound := by
    have power : (C.map ρ) ^ k = (C ^ k).map ρ := ((ρ.mapMatrix (m := n)).map_pow C k).symm
    rw [power]
    change ‖(((C ^ k) i j : ℚ) : ℂ)‖ ≤ (B : ℝ)
    rw [Complex.norm_ratCast, ← Rat.cast_abs]
    exact_mod_cast bounded k i j
  have nonnegativeLifted : 0 ≤ (C.map ρ).trace.re := by
    rw [rational_lifted_trace_real]
    exact_mod_cast nonnegativeTrace
  have result := matrix_trace_deficit_of_charpoly_factor (C.map ρ) (A.map ρ) bound liftedPowers
    nonnegativeLifted (Q.map ρ) liftedFactor
  rw [rational_lifted_trace_real] at result
  exact_mod_cast result

end TruthHarness
open scoped BigOperators Matrix

namespace TruthHarness

variable {σ n r : Type*} [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]

def rationalWordMatrix (model : σ → Matrix n n ℚ) : List σ → Matrix n n ℚ
  | [] => 1
  | letter :: rest => model letter * rationalWordMatrix model rest

theorem rational_word_matrix_append (model : σ → Matrix n n ℚ) (first second : List σ) :
    rationalWordMatrix model (first ++ second) = rationalWordMatrix model first * rationalWordMatrix model second := by
  induction first with
  | nil => simp [rationalWordMatrix]
  | cons letter rest ih => simp [rationalWordMatrix, ih, mul_assoc]

theorem rational_trace_deficit_from_reachable_rows (candidate : σ → Matrix n n ℚ)
    (reference : σ → Matrix r r ℚ) (x : n → ℚ) (y : r → ℚ) (shift : List σ)
    (P : (n → ℚ) →ₗ[ℚ] (r → ℚ))
    (projects : ∀ word, P (x ᵥ* rationalWordMatrix candidate word) = y ᵥ* rationalWordMatrix reference word)
    (referenceReachable : Submodule.span ℚ (Set.range fun word : List σ => y ᵥ* rationalWordMatrix reference word) = ⊤)
    (B : ℚ) (nonnegativeBound : 0 ≤ B)
    (bounded : ∀ k : Nat, ∀ i j, |((rationalWordMatrix candidate shift) ^ k) i j| ≤ B)
    (nonnegativeTrace : 0 ≤ (rationalWordMatrix candidate shift).trace) :
    -(rationalWordMatrix reference shift).trace ≤ (Fintype.card n : ℚ) - (Fintype.card r : ℚ) := by
  let C := rationalWordMatrix candidate shift
  let A := rationalWordMatrix reference shift
  let runC : List σ → (n → ℚ) := fun word => x ᵥ* rationalWordMatrix candidate word
  let runA : List σ → (r → ℚ) := fun word => y ᵥ* rationalWordMatrix reference word
  let S := Submodule.span ℚ (Set.range runC)
  have stepC (word) : C.transpose.toLin' (runC word) = runC (word ++ shift) := by
    rw [Matrix.toLin'_apply, Matrix.mulVec_transpose]
    simp [runC, C, rational_word_matrix_append, Matrix.vecMul_vecMul]
  have stepA (word) : A.transpose.toLin' (runA word) = runA (word ++ shift) := by
    rw [Matrix.toLin'_apply, Matrix.mulVec_transpose]
    simp [runA, A, rational_word_matrix_append, Matrix.vecMul_vecMul]
  have stable : ∀ v ∈ S, C.transpose.toLin' v ∈ S := by
    have retained : S ≤ S.comap C.transpose.toLin' := Submodule.span_le.mpr (by
      rintro _ ⟨word, rfl⟩
      change C.transpose.toLin' (runC word) ∈ S
      rw [stepC]
      exact Submodule.subset_span ⟨word ++ shift, rfl⟩)
    exact fun _ present => retained present
  let projection : S →ₗ[ℚ] (r → ℚ) := P.comp S.subtype
  have onto : Function.Surjective projection := by
    have mapTop : Submodule.span ℚ (Set.range runA) ≤ S.map P := Submodule.span_le.mpr (by
      rintro _ ⟨word, rfl⟩
      exact ⟨runC word, Submodule.subset_span ⟨word, rfl⟩, projects word⟩)
    change Submodule.span ℚ (Set.range runA) = ⊤ at referenceReachable
    rw [referenceReachable] at mapTop
    intro target
    obtain ⟨v, present, eq⟩ := mapTop (show target ∈ (⊤ : Submodule ℚ (r → ℚ)) by trivial)
    exact ⟨⟨v, present⟩, eq⟩
  have commutes : projection.comp (C.transpose.toLin'.restrict stable) = A.transpose.toLin'.comp projection := by
    let difference := P.comp C.transpose.toLin' - A.transpose.toLin'.comp P
    have includes : S ≤ LinearMap.ker difference := Submodule.span_le.mpr (by
      rintro _ ⟨word, rfl⟩
      change P (C.transpose.toLin' (runC word)) - A.transpose.toLin' (P (runC word)) = 0
      rw [stepC, show P (runC (word ++ shift)) = runA (word ++ shift) from projects _,
        show P (runC word) = runA word from projects _, stepA, sub_self])
    ext v i
    have zero := LinearMap.mem_ker.mp (includes v.property)
    change P (C.transpose.toLin' (v : n → ℚ)) - A.transpose.toLin' (P v) = 0 at zero
    exact congrFun (sub_eq_zero.mp zero) i
  exact rational_trace_deficit_of_invariant_quotient C A B nonnegativeBound bounded nonnegativeTrace S stable
    projection onto commutes

end TruthHarness
open scoped BigOperators Matrix

namespace TruthHarness

variable {σ n r : Type*} [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]

def rationalModelValue (model : σ → Matrix n n ℚ) (x z : n → ℚ) (word : List σ) : ℚ :=
  (x ᵥ* rationalWordMatrix model word) ⬝ᵥ z

private theorem word_matrix_nonnegative (model : σ → Matrix n n ℚ)
    (nonnegative : ∀ letter i j, 0 ≤ model letter i j) (word : List σ) (i j : n) :
    0 ≤ rationalWordMatrix model word i j := by
  induction word generalizing i j with
  | nil => simp [rationalWordMatrix, Matrix.one_apply]; split <;> norm_num
  | cons letter rest ih =>
    rw [rationalWordMatrix, Matrix.mul_apply]
    exact Finset.sum_nonneg fun k _ => mul_nonneg (nonnegative letter i k) (ih k j)

private def repeatWord (word : List σ) : Nat → List σ
  | 0 => []
  | k + 1 => word ++ repeatWord word k

private theorem repeat_word_matrix (model : σ → Matrix n n ℚ) (word : List σ) (k : Nat) :
    rationalWordMatrix model (repeatWord word k) = rationalWordMatrix model word ^ k := by
  induction k with
  | zero => simp [repeatWord, rationalWordMatrix]
  | succ k ih => rw [repeatWord, rational_word_matrix_append, ih, pow_succ']

omit [DecidableEq n] in
private theorem nonnegative_row_action (M : Matrix n n ℚ) (x : n → ℚ)
    (entries : ∀ i j, 0 ≤ M i j) (row : ∀ i, 0 ≤ x i) (j : n) : 0 ≤ (x ᵥ* M) j :=
  Finset.sum_nonneg fun i _ => mul_nonneg (row i) (entries i j)

omit [DecidableEq n] in
private theorem nonnegative_column_action (M : Matrix n n ℚ) (z : n → ℚ)
    (entries : ∀ i j, 0 ≤ M i j) (column : ∀ j, 0 ≤ z j) (i : n) : 0 ≤ (M *ᵥ z) i :=
  Finset.sum_nonneg fun j _ => mul_nonneg (entries i j) (column j)

theorem substochastic_series_uniform_bound (model : σ → Matrix n n ℚ) (x z : n → ℚ)
    (nonnegative : ∀ letter i j, 0 ≤ model letter i j)
    (rowCounts : ∀ letter i, ∑ j, model letter i j ≤ 1) (initial : ∀ i, 0 ≤ x i)
    (V : ℚ) (VNonnegative : 0 ≤ V) (finalBound : ∀ i, z i ≤ V) (word : List σ) :
    rationalModelValue model x z word ≤ (∑ i, x i) * V := by
  induction word generalizing x with
  | nil =>
    simp only [rationalModelValue, rationalWordMatrix, Matrix.vecMul_one, dotProduct]
    calc
      ∑ i, x i * z i ≤ ∑ i, x i * V := Finset.sum_le_sum fun i _ => mul_le_mul_of_nonneg_left (finalBound i) (initial i)
      _ = (∑ i, x i) * V := by rw [Finset.sum_mul]
  | cons letter rest ih =>
    let next := x ᵥ* model letter
    have nextNonnegative : ∀ i, 0 ≤ next i := nonnegative_row_action _ _ (nonnegative letter) initial
    have mass : ∑ i, next i ≤ ∑ i, x i := by
      simp only [next, Matrix.vecMul, dotProduct]
      rw [Finset.sum_comm]
      simp_rw [← Finset.mul_sum]
      exact Finset.sum_le_sum fun i _ => by
        simpa only [mul_one] using mul_le_mul_of_nonneg_left (rowCounts letter i) (initial i)
    have reduced : rationalModelValue model x z (letter :: rest) = rationalModelValue model next z rest := by
      simp [rationalModelValue, rationalWordMatrix, next, Matrix.vecMul_vecMul]
    rw [reduced]
    exact (ih next nextNonnegative).trans (mul_le_mul_of_nonneg_right mass VNonnegative)

theorem bounded_nonnegative_series_bounds_powers (model : σ → Matrix n n ℚ) (x z : n → ℚ)
    (transitions : ∀ letter i j, 0 ≤ model letter i j) (initial : ∀ i, 0 ≤ x i) (output : ∀ i, 0 ≤ z i)
    (accessible : ∀ i, ∃ word, 0 < (x ᵥ* rationalWordMatrix model word) i)
    (observable : ∀ j, ∃ word, 0 < (rationalWordMatrix model word *ᵥ z) j)
    (U : ℚ) (upperNonnegative : 0 ≤ U) (upper : ∀ word, rationalModelValue model x z word ≤ U)
    (shift : List σ) :
    ∃ B : ℚ, 0 ≤ B ∧ ∀ k : Nat, ∀ i j, |(rationalWordMatrix model shift ^ k) i j| ≤ B := by
  classical
  choose pre prePos using accessible
  choose post postPos using observable
  let p (i : n) := x ᵥ* rationalWordMatrix model (pre i)
  let q (j : n) := rationalWordMatrix model (post j) *ᵥ z
  let weight (i j : n) := p i i * q j j
  have pos (i j : n) : 0 < weight i j := mul_pos (prePos i) (postPos j)
  have ratioNonnegative (i j : n) : 0 ≤ U / weight i j := div_nonneg upperNonnegative (pos i j).le
  refine ⟨∑ i, ∑ j, U / weight i j, Finset.sum_nonneg (fun i _ => Finset.sum_nonneg fun j _ => ratioNonnegative i j), ?_⟩
  intro k i j
  let G := rationalWordMatrix model shift ^ k
  have entries : ∀ a b, 0 ≤ G a b := by
    intro a b
    change 0 ≤ (rationalWordMatrix model shift ^ k) a b
    rw [← repeat_word_matrix model shift k]
    exact word_matrix_nonnegative model transitions _ a b
  have pNonnegative : ∀ a, 0 ≤ p i a :=
    nonnegative_row_action _ _ (word_matrix_nonnegative model transitions _) initial
  have qNonnegative : ∀ b, 0 ≤ q j b :=
    nonnegative_column_action _ _ (word_matrix_nonnegative model transitions _) output
  have inner : p i i * G i j ≤ (p i ᵥ* G) j :=
    Finset.single_le_sum (fun a _ => mul_nonneg (pNonnegative a) (entries a j)) (Finset.mem_univ i)
  have outer : (p i ᵥ* G) j * q j j ≤ (p i ᵥ* G) ⬝ᵥ q j :=
    Finset.single_le_sum (fun b _ => mul_nonneg (nonnegative_row_action G (p i) entries pNonnegative b)
      (qNonnegative b)) (Finset.mem_univ j)
  have sandwich : weight i j * G i j ≤ U := calc
    weight i j * G i j = p i i * G i j * q j j := by dsimp [weight]; ring
    _ ≤ (p i ᵥ* G) j * q j j := mul_le_mul_of_nonneg_right inner (qNonnegative j)
    _ ≤ (p i ᵥ* G) ⬝ᵥ q j := outer
    _ = rationalModelValue model x z (pre i ++ repeatWord shift k ++ post j) := by
      rw [rationalModelValue, rational_word_matrix_append, rational_word_matrix_append, repeat_word_matrix]
      unfold p q G
      rw [Matrix.dotProduct_mulVec, Matrix.vecMul_vecMul, Matrix.vecMul_vecMul]
      simp [mul_assoc]
    _ ≤ U := upper _
  change |G i j| ≤ _
  rw [abs_of_nonneg (entries i j)]
  calc
    G i j ≤ U / weight i j := (le_div_iff₀ (pos i j)).mpr (by simpa [mul_comm] using sandwich)
    _ ≤ ∑ b, U / weight i b := Finset.single_le_sum (fun b _ => ratioNonnegative i b) (Finset.mem_univ j)
    _ ≤ ∑ a, ∑ b, U / weight a b := Finset.single_le_sum
      (fun a _ => Finset.sum_nonneg fun b _ => ratioNonnegative a b) (Finset.mem_univ i)

theorem reachable_nonnegative_series_trace_deficit (candidate : σ → Matrix n n ℚ)
    (reference : σ → Matrix r r ℚ) (x z : n → ℚ) (y : r → ℚ) (shift : List σ)
    (transitions : ∀ letter i j, 0 ≤ candidate letter i j) (initial : ∀ i, 0 ≤ x i) (output : ∀ i, 0 ≤ z i)
    (accessible : ∀ i, ∃ word, 0 < (x ᵥ* rationalWordMatrix candidate word) i)
    (observable : ∀ j, ∃ word, 0 < (rationalWordMatrix candidate word *ᵥ z) j)
    (U : ℚ) (upperNonnegative : 0 ≤ U) (upper : ∀ word, rationalModelValue candidate x z word ≤ U)
    (P : (n → ℚ) →ₗ[ℚ] (r → ℚ))
    (projects : ∀ word, P (x ᵥ* rationalWordMatrix candidate word) = y ᵥ* rationalWordMatrix reference word)
    (referenceReachable : Submodule.span ℚ (Set.range fun word : List σ => y ᵥ* rationalWordMatrix reference word) = ⊤) :
    -(rationalWordMatrix reference shift).trace ≤ (Fintype.card n : ℚ) - (Fintype.card r : ℚ) := by
  obtain ⟨B, BNonnegative, powers⟩ := bounded_nonnegative_series_bounds_powers candidate x z transitions initial
    output accessible observable U upperNonnegative upper shift
  have nonnegativeTrace : 0 ≤ (rationalWordMatrix candidate shift).trace :=
    Finset.sum_nonneg fun i _ => word_matrix_nonnegative candidate transitions shift i i
  exact rational_trace_deficit_from_reachable_rows candidate reference x y shift P projects referenceReachable
    B BNonnegative powers nonnegativeTrace

end TruthHarness
open scoped BigOperators Matrix

namespace TruthHarness

variable {σ n r : Type*} [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]

def rationalPrefixRows (model : σ → Matrix r r ℚ) (initial : r → ℚ) (prefixes : r → List σ) : Matrix r r ℚ :=
  Matrix.of fun i => initial ᵥ* rationalWordMatrix model (prefixes i)

def rationalSuffixColumns (model : σ → Matrix n n ℚ) (output : n → ℚ) (suffixes : r → List σ) : Matrix n r ℚ :=
  Matrix.of fun i j => (rationalWordMatrix model (suffixes j) *ᵥ output) i

theorem trace_deficit_from_checked_hankel (candidate : σ → Matrix n n ℚ)
    (reference : σ → Matrix r r ℚ) (x z : n → ℚ) (y f : r → ℚ) (shift : List σ)
    (transitions : ∀ letter i j, 0 ≤ candidate letter i j) (initial : ∀ i, 0 ≤ x i) (output : ∀ i, 0 ≤ z i)
    (accessible : ∀ i, ∃ word, 0 < (x ᵥ* rationalWordMatrix candidate word) i)
    (observable : ∀ j, ∃ word, 0 < (rationalWordMatrix candidate word *ᵥ z) j)
    (U : ℚ) (upperNonnegative : 0 ≤ U) (upper : ∀ word, rationalModelValue candidate x z word ≤ U)
    (agrees : ∀ word, rationalModelValue candidate x z word = rationalModelValue reference y f word)
    (prefixes suffixes : r → List σ) (inverse : Matrix r r ℚ)
    (rightInverse : (rationalPrefixRows reference y prefixes * rationalSuffixColumns reference f suffixes) * inverse = 1) :
    -(rationalWordMatrix reference shift).trace ≤ (Fintype.card n : ℚ) - (Fintype.card r : ℚ) := by
  classical
  let R := rationalPrefixRows reference y prefixes
  let O := rationalSuffixColumns reference f suffixes
  let T := rationalSuffixColumns candidate z suffixes
  have forward : R * (O * inverse) = 1 := by simpa only [R, O, mul_assoc] using rightInverse
  have reverse : (O * inverse) * R = 1 := mul_eq_one_comm.mp forward
  have observationRight : O * (inverse * R) = 1 := by simpa only [mul_assoc] using reverse
  let P := (T * (inverse * R)).transpose.toLin'
  have projects (word : List σ) :
      P (x ᵥ* rationalWordMatrix candidate word) = y ᵥ* rationalWordMatrix reference word := by
    have observes : (x ᵥ* rationalWordMatrix candidate word) ᵥ* T =
        (y ᵥ* rationalWordMatrix reference word) ᵥ* O := by
      ext j
      change (x ᵥ* rationalWordMatrix candidate word) ⬝ᵥ (rationalWordMatrix candidate (suffixes j) *ᵥ z) =
        (y ᵥ* rationalWordMatrix reference word) ⬝ᵥ (rationalWordMatrix reference (suffixes j) *ᵥ f)
      simpa only [Matrix.dotProduct_mulVec, Matrix.vecMul_vecMul] using
        (show (x ᵥ* (rationalWordMatrix candidate word * rationalWordMatrix candidate (suffixes j))) ⬝ᵥ z =
          (y ᵥ* (rationalWordMatrix reference word * rationalWordMatrix reference (suffixes j))) ⬝ᵥ f by
            simpa only [rationalModelValue, rational_word_matrix_append] using agrees (word ++ suffixes j))
    unfold P
    rw [Matrix.toLin'_apply, Matrix.mulVec_transpose, ← Matrix.vecMul_vecMul, observes,
      Matrix.vecMul_vecMul, observationRight, Matrix.vecMul_one]
  have referenceReachable : Submodule.span ℚ (Set.range fun word : List σ => y ᵥ* rationalWordMatrix reference word) = ⊤ := by
    apply top_unique
    intro target _
    have expand : (target ᵥ* (O * inverse)) ᵥ* R = target := by
      rw [Matrix.vecMul_vecMul, reverse, Matrix.vecMul_one]
    rw [← expand, Matrix.vecMul_eq_sum]
    apply Submodule.sum_mem
    intro i _
    apply Submodule.smul_mem
    exact Submodule.subset_span ⟨prefixes i, rfl⟩
  exact reachable_nonnegative_series_trace_deficit candidate reference x z y shift transitions initial output
    accessible observable U upperNonnegative upper P projects referenceReachable

end TruthHarness
open scoped BigOperators Matrix

namespace TruthHarness

theorem rational_growth_trace_deficit_of_invariant_quotient {n r : Type*}
    [Fintype n] [DecidableEq n] [Fintype r] [DecidableEq r]
    (C : Matrix n n ℚ) (A : Matrix r r ℚ) (B rate : ℚ) (positiveRate : 0 < rate)
    (nonnegativeBound : 0 ≤ B) (bounded : ∀ k : Nat, ∀ i j, |(C ^ k) i j| ≤ B * rate ^ k)
    (nonnegativeTrace : 0 ≤ C.trace) (reachable : Submodule ℚ (n → ℚ))
    (stable : ∀ x ∈ reachable, C.transpose.toLin' x ∈ reachable)
    (projection : reachable →ₗ[ℚ] (r → ℚ)) (onto : Function.Surjective projection)
    (commutes : projection.comp (C.transpose.toLin'.restrict stable) = A.transpose.toLin'.comp projection) :
    -A.trace ≤ ((Fintype.card n : ℚ) - (Fintype.card r : ℚ)) * rate := by
  let C' : Matrix n n ℚ := rate⁻¹ • C
  let A' : Matrix r r ℚ := rate⁻¹ • A
  have bounded' (k : Nat) (i j : n) : |(C' ^ k) i j| ≤ B := by
    have power : C' ^ k = (rate⁻¹ ^ k) • C ^ k := smul_pow rate⁻¹ C k
    rw [power]
    change |(rate⁻¹ ^ k) * (C ^ k) i j| ≤ B
    rw [abs_mul, abs_of_nonneg (pow_nonneg (inv_nonneg.mpr positiveRate.le) k), inv_pow]
    calc
      _ ≤ (rate ^ k)⁻¹ * (B * rate ^ k) := mul_le_mul_of_nonneg_left (bounded k i j)
        (inv_nonneg.mpr (pow_nonneg positiveRate.le k))
      _ = B := by field_simp
  have mapC : C'.transpose.toLin' = rate⁻¹ • C.transpose.toLin' := by
    simp [C', Matrix.transpose_smul]
  have mapA : A'.transpose.toLin' = rate⁻¹ • A.transpose.toLin' := by
    simp [A', Matrix.transpose_smul]
  have stable' : ∀ x ∈ reachable, C'.transpose.toLin' x ∈ reachable := by
    intro x present
    rw [mapC]
    exact reachable.smul_mem _ (stable x present)
  have restrict_eq : C'.transpose.toLin'.restrict stable' =
      rate⁻¹ • C.transpose.toLin'.restrict stable := by
    ext x i
    have entry := DFunLike.congr_fun mapC (x : n → ℚ)
    exact congrFun entry i
  have commutes' : projection.comp (C'.transpose.toLin'.restrict stable') =
      A'.transpose.toLin'.comp projection := by
    rw [restrict_eq, mapA, LinearMap.comp_smul, LinearMap.smul_comp, commutes]
  have trace' : 0 ≤ C'.trace := by
    change 0 ≤ (rate⁻¹ • C).trace
    rw [Matrix.trace_smul]
    exact mul_nonneg (inv_nonneg.mpr positiveRate.le) nonnegativeTrace
  have normalized := rational_trace_deficit_of_invariant_quotient C' A' B nonnegativeBound bounded' trace'
    reachable stable' projection onto commutes'
  change -(rate⁻¹ • A).trace ≤ (Fintype.card n : ℚ) - (Fintype.card r : ℚ) at normalized
  rw [Matrix.trace_smul, smul_eq_mul, ← mul_neg, mul_comm] at normalized
  exact (div_le_iff₀ positiveRate).mp (by simpa only [div_eq_mul_inv] using normalized)

end TruthHarness

#print axioms TruthHarness.trace_deficit_from_checked_hankel
#print axioms TruthHarness.substochastic_series_uniform_bound
#print axioms TruthHarness.rational_growth_trace_deficit_of_invariant_quotient
