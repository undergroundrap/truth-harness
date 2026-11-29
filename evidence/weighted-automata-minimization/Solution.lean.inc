
def rationalHankel {Symbol : Type} {rank : Nat} (series : List Symbol → Rat)
    (pre tail : Fin rank → List Symbol) : Fin rank → Fin rank → Rat :=
  fun i j => series (pre i ++ tail j)

def rationalUnitRows (n : Nat) : Fin n → Fin n → Rat :=
  fun i j => if i = j then 1 else 0

private theorem rat_rows_single {n : Nat} (entries : Fin n → Rat) (target : Fin n) :
    rationalRowSum (fun i => if i = target then entries i else 0) = entries target := by
  induction n with
  | zero => exact Fin.elim0 target
  | succ n previous =>
    refine Fin.cases ?_ ?_ target
    · simp [rat_rows_succ, Fin.succ_ne_zero, rat_rows_zero, Rat.add_zero]
    · intro j
      simp only [rat_rows_succ]
      simp [previous, (Fin.succ_ne_zero j).symm, Rat.zero_add]

private theorem rational_unit_product {n : Nat} (vector : Fin n → Rat) :
    rationalRowProduct vector (rationalUnitRows n) = vector := by
  funext j
  unfold rationalRowProduct
  have terms : (fun i => vector i * rationalUnitRows n i j) =
      (fun i => if i = j then vector i else 0) := by
    funext i
    by_cases ij : i = j <;> simp [rationalUnitRows, ij, Rat.mul_one, Rat.mul_zero]
  rw [terms, rat_rows_single]

private theorem rational_zero_product {n m : Nat} (rows : Fin n → Fin m → Rat) :
    rationalRowProduct (fun _ => 0) rows = fun _ => 0 := by
  funext j
  simp [rationalRowProduct, Rat.zero_mul, rat_rows_zero]

private theorem rational_dependent_rows (dimension : Nat) {count : Nat}
    (tooMany : dimension < count) (rows : Fin count → Fin dimension → Rat) :
    ∃ coefficients : Fin count → Rat, (∃ i, coefficients i ≠ 0) ∧
      rationalRowProduct coefficients rows = fun _ => 0 := by
  induction dimension generalizing count with
  | zero =>
    cases count with
    | zero => omega
    | succ count =>
      refine ⟨Fin.cases 1 (fun _ => 0), ⟨0, by change (1 : Rat) ≠ 0; decide⟩, ?_⟩
      funext j
      exact Fin.elim0 j
  | succ dimension previous =>
    cases count with
    | zero => omega
    | succ count =>
      by_cases found : ∃ pivot, rows 0 pivot ≠ 0
      · obtain ⟨pivot, nonzero⟩ := found
        let swap (j : Fin (dimension + 1)) : Fin (dimension + 1) :=
          if j = 0 then pivot else if j = pivot then 0 else j
        have swapZero : swap 0 = pivot := by simp [swap]
        have reverseSwap (j : Fin (dimension + 1)) : swap (swap j) = j := by
          by_cases pivotIsZero : pivot = 0
          · by_cases first : j = 0 <;> simp [swap, pivotIsZero, first]
          · by_cases first : j = 0
            · simp [swap, first, pivotIsZero]
            · by_cases atPivot : j = pivot
              · simp [swap, atPivot, pivotIsZero]
              · simp [swap, first, atPivot]
        let scale (i : Fin count) : Rat := rows i.succ pivot / rows 0 pivot
        let reduced (i : Fin count) (j : Fin (dimension + 1)) : Rat :=
          rows i.succ j - scale i * rows 0 j
        have pivotCleared (i : Fin count) : reduced i pivot = 0 := by
          unfold reduced scale
          rw [Rat.div_mul_cancel nonzero, Rat.sub_self]
        obtain ⟨weights, ⟨active, activeWeight⟩, vanished⟩ :=
          previous (by omega) (fun i j => reduced i (swap j.succ))
        let sumScale := rationalRowSum (fun i => weights i * scale i)
        let combined : Fin (count + 1) → Rat := Fin.cases (-sumScale) weights
        have weightsAct : combined active.succ ≠ 0 := by simpa [combined] using activeWeight
        refine ⟨combined, ⟨active.succ, weightsAct⟩, ?_⟩
        have fullSum (j : Fin (dimension + 1)) :
            rationalRowProduct combined rows j =
              rationalRowSum (fun i => weights i * reduced i j) := by
          unfold rationalRowProduct
          rw [rat_rows_succ]
          change -sumScale * rows 0 j + rationalRowSum (fun i => weights i * rows i.succ j) = _
          have expanded : (fun i => weights i * reduced i j) =
              (fun i => weights i * rows i.succ j + -(weights i * scale i * rows 0 j)) := by
            funext i
            simp only [reduced, Rat.sub_eq_add_neg, Rat.mul_add, Rat.mul_neg, Rat.mul_assoc]
          rw [expanded, rat_rows_add, rat_rows_neg, rat_rows_right_mul, Rat.neg_mul]
          exact Rat.add_comm _ _
        have every (j : Fin (dimension + 1)) : rationalRowProduct combined rows (swap j) = 0 := by
          refine Fin.cases ?_ ?_ j
          · rw [fullSum, swapZero]
            simp [pivotCleared, Rat.mul_zero, rat_rows_zero]
          · intro column
            rw [fullSum]
            exact congrFun vanished column
        funext j
        rw [← reverseSwap j]
        exact every (swap j)
      · have firstZero (j : Fin (dimension + 1)) : rows 0 j = 0 := by
          by_cases value : rows 0 j = 0
          · exact value
          · exact False.elim (found ⟨j, value⟩)
        refine ⟨Fin.cases 1 (fun _ => 0), ⟨0, by change (1 : Rat) ≠ 0; decide⟩, ?_⟩
        funext j
        simp [rationalRowProduct, rat_rows_succ, firstZero, Rat.mul_zero, Rat.zero_mul, rat_rows_zero, Rat.zero_add]

private theorem rational_dimension_le {n count : Nat} (rows : Fin count → Fin n → Rat)
    (independent : ∀ coefficients, rationalRowProduct coefficients rows = (fun _ => 0) →
      coefficients = fun _ => 0) : count ≤ n := by
  apply Nat.le_of_not_gt
  intro tooMany
  obtain ⟨coefficients, ⟨active, nonzero⟩, vanishes⟩ := rational_dependent_rows n tooMany rows
  exact nonzero (congrFun (independent coefficients vanishes) active)

private theorem rational_run_append {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (row : Fin n → Rat) (pre tail : List Symbol) :
    rationalAutomataRun matrices row (pre ++ tail) =
      rationalAutomataRun matrices (rationalAutomataRun matrices row pre) tail := by
  induction pre generalizing row with
  | nil => rfl
  | cons letter rest previous => exact previous (rationalRowProduct row (matrices letter))

def rationalAutomataColumn {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (final : Fin n → Rat) : List Symbol → Fin n → Rat
  | [] => final
  | letter :: rest => fun index => rationalAutomataOutput (matrices letter index) (rationalAutomataColumn matrices final rest)

private theorem rational_column_output {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (final row : Fin n → Rat) (word : List Symbol) :
    rationalAutomataOutput (rationalAutomataRun matrices row word) final =
      rationalAutomataOutput row (rationalAutomataColumn matrices final word) := by
  induction word generalizing row with
  | nil => rfl
  | cons letter rest previous =>
    simp only [rationalAutomataRun, previous, rationalAutomataColumn]
    exact congrFun (rational_row_product_compose row (matrices letter) _) 0

theorem rational_automata_hankel_lower_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol)
    (inverse : Fin rank → Fin rank → Rat)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word)
    (rightInverse : (fun i => rationalRowProduct (rationalHankel series pre tail i) inverse) =
      rationalUnitRows rank) :
    rank ≤ n := by
  let reachable (i : Fin rank) := rationalAutomataRun matrices initial (pre i)
  let observable (i : Fin n) (j : Fin rank) := rationalAutomataColumn matrices final (tail j) i
  have factors : (fun i => rationalRowProduct (reachable i) observable) =
      rationalHankel series pre tail := by
    funext i j
    have compute := agrees (pre i ++ tail j)
    rw [rational_run_append, rational_column_output] at compute
    exact compute
  apply rational_dimension_le reachable
  intro weights vanished
  have corners : rationalRowProduct weights (rationalHankel series pre tail) = (fun _ => 0) := by
    rw [← factors, ← rational_row_product_compose, vanished, rational_zero_product]
  have identity := rational_row_product_compose weights (rationalHankel series pre tail) inverse
  rw [corners, rational_zero_product, rightInverse, rational_unit_product] at identity
  exact identity.symm
