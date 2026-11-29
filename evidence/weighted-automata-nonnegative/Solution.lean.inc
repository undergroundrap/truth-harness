
private theorem rat_rows_mono {n : Nat} (x y : Fin n → Rat)
    (le : ∀ i, x i ≤ y i) : rationalRowSum x ≤ rationalRowSum y := by
  induction n with
  | zero => exact Rat.le_refl
  | succ n previous =>
    rw [rat_rows_succ, rat_rows_succ]
    exact Rat.le_trans (Rat.add_le_add_right.mpr (le 0))
      (Rat.add_le_add_left.mpr (previous (fun i => x i.succ) (fun i => y i.succ) (fun i => le i.succ)))

private theorem rat_rows_const (n : Nat) (value : Rat) :
    rationalRowSum (fun _ : Fin n => value) = (n : Rat) * value := by
  induction n with
  | zero => exact (Rat.zero_mul _).symm
  | succ n previous =>
    rw [rat_rows_succ, previous]
    change value + (n : Rat) * value = ((n + 1 : Nat) : Rat) * value
    rw [Rat.natCast_add, Rat.add_mul]
    change value + (n : Rat) * value = (n : Rat) * value + 1 * value
    rw [Rat.one_mul, Rat.add_comm]

private theorem rat_rows_max {n : Nat} (entry : Fin (n + 1) → Rat) :
    ∃ i, ∀ j, entry j ≤ entry i := by
  induction n with
  | zero =>
    refine ⟨0, ?_⟩
    exact fun j => Fin.cases (Rat.le_refl) (fun i => Fin.elim0 i) j
  | succ n previous =>
    obtain ⟨best, compare⟩ := previous (fun i => entry i.succ)
    rcases Rat.le_total (a := entry 0) (b := entry best.succ) with first | rest
    · exact ⟨best.succ, fun j => Fin.cases first compare j⟩
    · exact ⟨0, fun j => Fin.cases (Rat.le_refl) (fun i => Rat.le_trans (compare i) rest) j⟩

private theorem rat_term_le_rows {n : Nat} (entry : Fin n → Rat)
    (nonnegative : ∀ i, 0 ≤ entry i) (i : Fin n) : entry i ≤ rationalRowSum entry := by
  rw [← rat_rows_single entry i]
  apply rat_rows_mono
  intro j
  by_cases same : j = i <;> simp [same, nonnegative]

private theorem rat_mul_mono {a b c d : Rat} (first : a ≤ b) (second : c ≤ d)
    (nonnegB : 0 ≤ b) (nonnegC : 0 ≤ c) : a * c ≤ b * d :=
  Rat.le_trans (Rat.mul_le_mul_of_nonneg_right first nonnegC)
    (Rat.mul_le_mul_of_nonneg_left second nonnegB)

private theorem rat_mul_exchange (a b c d : Rat) : (a * b) * (c * d) = (a * c) * (b * d) := by
  rw [Rat.mul_assoc, Rat.mul_assoc a c, ← Rat.mul_assoc b c d, Rat.mul_comm b c, Rat.mul_assoc c b d]

private theorem rational_fin_injection {rank width : Nat}
    (pick : Fin rank → Fin width) (injective : ∀ i j, pick i = pick j → i = j) : rank ≤ width := by
  apply rational_dimension_le (fun i => rationalUnitRows width (pick i))
  intro coefficients vanishes
  funext i
  have probe := congrFun vanishes (pick i)
  change rationalRowSum (fun j => coefficients j * rationalUnitRows width (pick j) (pick i)) = 0 at probe
  have entries : (fun j => coefficients j * rationalUnitRows width (pick j) (pick i)) =
      (fun j => if j = i then coefficients j else 0) := by
    funext j
    by_cases equal : j = i
    · simp [equal, rationalUnitRows, Rat.mul_one]
    · have distinct : pick j ≠ pick i := fun same => equal (injective j i same)
      simp [rationalUnitRows, equal, distinct, Rat.mul_zero]
  rwa [entries, rat_rows_single] at probe

def rationalNonnegativeSeparation {rank : Nat} (H : Fin rank → Fin rank → Rat) : Prop :=
  (∀ i, 0 < H i i) ∧
  ∀ i j, i ≠ j →
    (((rank - 1 : Nat) : Rat) * ((rank - 1 : Nat) : Rat)) * (H i j * H j i) < H i i * H j j

private theorem rational_nonnegative_factor_bound {rank width : Nat}
    (H : Fin rank → Fin rank → Rat)
    (P : Fin rank → Fin width → Rat) (Q : Fin width → Fin rank → Rat)
    (pn : ∀ i s, 0 ≤ P i s) (qn : ∀ s j, 0 ≤ Q s j)
    (factor : ∀ i, rationalRowProduct (P i) Q = H i)
    (separated : rationalNonnegativeSeparation H) : rank ≤ width := by
  apply Nat.le_of_not_gt
  intro fewer
  rcases separated with ⟨positive, cross⟩
  cases width with
  | zero =>
    let i : Fin rank := ⟨0, by omega⟩
    have empty : rationalRowProduct (P i) Q i = 0 := rfl
    have impossible := positive i
    rw [← factor i, empty] at impossible
    exact (Rat.not_lt.mpr (Rat.le_refl)) impossible
  | succ width =>
    let part (i j : Fin rank) (s : Fin (width + 1)) := P i s * Q s j
    have nn (i j : Fin rank) (s : Fin (width + 1)) : 0 ≤ part i j s :=
      Rat.mul_nonneg (pn i s) (qn s j)
    have total (i j : Fin rank) : rationalRowSum (part i j) = H i j := congrFun (factor i) j
    let heavy (i : Fin rank) := Classical.choose (rat_rows_max (part i i))
    have large (i : Fin rank) : H i i ≤ ((width + 1 : Nat) : Rat) * part i i (heavy i) := by
      rw [← total i i, ← rat_rows_const]
      exact rat_rows_mono _ _ (Classical.choose_spec (rat_rows_max (part i i)))
    let budget : Rat := ((rank - 1 : Nat) : Rat)
    have budgetNonnegative : 0 ≤ budget := Rat.natCast_nonneg
    have enough : ((width + 1 : Nat) : Rat) ≤ budget := Rat.natCast_le_natCast.mpr (by omega)
    have budgeted (i : Fin rank) : H i i ≤ budget * part i i (heavy i) :=
      Rat.le_trans (large i) (Rat.mul_le_mul_of_nonneg_right enough (nn i i (heavy i)))
    have bounded (i j : Fin rank) (s : Fin (width + 1)) : part i j s ≤ H i j := by
      rw [← total]
      exact rat_term_le_rows _ (nn i j) s
    have nonnegative (i j : Fin rank) : 0 ≤ H i j := Rat.le_trans (nn i j 0) (bounded i j 0)
    have exchange (i j : Fin rank) (s : Fin (width + 1)) :
        part i i s * part j j s = part i j s * part j i s := by
      unfold part
      rw [rat_mul_exchange, rat_mul_exchange (P i s) (Q s j), Rat.mul_comm (Q s i) (Q s j)]
    have distinct : ∀ i j, heavy i = heavy j → i = j := by
      intro i j same
      by_cases equal : i = j
      · exact equal
      · exfalso
        let s := heavy i
        have larger : H i i * H j j ≤ (budget * part i i s) * (budget * part j j s) := by
          apply rat_mul_mono (budgeted i)
          · simpa only [s, same] using budgeted j
          · exact Rat.mul_nonneg budgetNonnegative (nn i i s)
          · exact Rat.le_of_lt (positive j)
        rw [rat_mul_exchange, exchange] at larger
        have crossing := rat_mul_mono (bounded i j s) (bounded j i s) (nonnegative i j) (nn j i s)
        have exceeds := Rat.le_trans larger (Rat.mul_le_mul_of_nonneg_left crossing
          (Rat.mul_nonneg budgetNonnegative budgetNonnegative))
        exact (Rat.not_lt.mpr exceeds) (cross i j equal)
    exact (Nat.not_lt_of_ge (rational_fin_injection heavy distinct)) fewer

private theorem rational_row_nonnegative {n m : Nat} (row : Fin n → Rat)
    (matrix : Fin n → Fin m → Rat) (rn : ∀ i, 0 ≤ row i) (mn : ∀ i j, 0 ≤ matrix i j) :
    ∀ j, 0 ≤ rationalRowProduct row matrix j := by
  intro j
  change 0 ≤ rationalRowSum (fun i => row i * matrix i j)
  rw [← rat_rows_zero n]
  exact rat_rows_mono _ _ (fun i => Rat.mul_nonneg (rn i) (mn i j))

theorem rational_automata_nonnegative_state_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol)
    (mn : ∀ a i j, 0 ≤ matrices a i j) (initialNonnegative : ∀ i, 0 ≤ initial i)
    (finalNonnegative : ∀ i, 0 ≤ final i)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word)
    (separated : rationalNonnegativeSeparation (rationalHankel series pre tail)) : rank ≤ n := by
  have forward (word : List Symbol) (row : Fin n → Rat) (rn : ∀ i, 0 ≤ row i) :
      ∀ i, 0 ≤ rationalAutomataRun matrices row word i := by
    induction word generalizing row with
    | nil => exact rn
    | cons a rest previous =>
      exact previous (rationalRowProduct row (matrices a)) (rational_row_nonnegative row _ rn (mn a))
  have backward (word : List Symbol) : ∀ i, 0 ≤ rationalAutomataColumn matrices final word i := by
    induction word with
    | nil => exact finalNonnegative
    | cons a rest previous =>
      intro i
      exact rational_row_nonnegative (matrices a i) (fun j (_ : Fin 1) =>
        rationalAutomataColumn matrices final rest j) (mn a i) (fun j _ => previous j) 0
  apply rational_nonnegative_factor_bound (rationalHankel series pre tail)
    (fun i => rationalAutomataRun matrices initial (pre i))
    (fun s j => rationalAutomataColumn matrices final (tail j) s)
    (fun i => forward (pre i) initial initialNonnegative)
    (fun _ j => backward (tail j) _) _ separated
  intro i
  funext j
  have exactValue := agrees (pre i ++ tail j)
  rw [rational_run_append, rational_column_output] at exactValue
  exact exactValue
