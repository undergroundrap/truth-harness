
private theorem rational_last_nonzero {n : Nat} (entries : Fin n → Rat)
    (some : ∃ i, entries i ≠ 0) :
    ∃ i, entries i ≠ 0 ∧ ∀ j, i.val < j.val → entries j = 0 := by
  induction n with
  | zero =>
    obtain ⟨i, _⟩ := some
    exact Fin.elim0 i
  | succ n previous =>
    by_cases tailActive : ∃ i : Fin n, entries i.succ ≠ 0
    · obtain ⟨i, active, last⟩ := previous (fun j => entries j.succ) tailActive
      refine ⟨i.succ, active, ?_⟩
      intro j
      refine Fin.cases ?_ ?_ j
      · intro impossible
        change i.val + 1 < 0 at impossible
        omega
      · intro k later
        apply last k
        change i.val + 1 < k.val + 1 at later
        omega
    · have tailZero (i : Fin n) : entries i.succ = 0 := by
        by_cases value : entries i.succ = 0
        · exact value
        · exact False.elim (tailActive ⟨i, value⟩)
      have active : entries 0 ≠ 0 := by
        obtain ⟨i, nonzero⟩ := some
        refine Fin.cases ?_ ?_ i nonzero
        · exact fun h => h
        · intro j h
          exact False.elim (h (tailZero j))
      refine ⟨0, active, ?_⟩
      intro j
      refine Fin.cases ?_ ?_ j
      · intro impossible
        change 0 < 0 at impossible
        omega
      · exact fun k _ => tailZero k

private theorem rational_prefix_suffix_horizon {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (word : List Symbol) (nonzero : rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≠ 0)
    (cross : ∀ i j : Fin (word.length + 1), i.val < j.val →
      rationalAutomataOutput (rationalAutomataRun matrices initial (word.take i.val ++ word.drop j.val)) final = 0) :
    word.length < n := by
  let rows (i : Fin (word.length + 1)) := rationalAutomataRun matrices initial (word.take i.val)
  have independent (coefficients : Fin (word.length + 1) → Rat)
      (vanishes : rationalRowProduct coefficients rows = (fun _ => 0)) : coefficients = fun _ => 0 := by
    apply Classical.byContradiction
    intro unequal
    have some : ∃ i, coefficients i ≠ 0 := by
      apply Classical.byContradiction
      intro none
      apply unequal
      funext i
      by_cases value : coefficients i = 0
      · exact value
      · exact False.elim (none ⟨i, value⟩)
    obtain ⟨last, active, after⟩ := rational_last_nonzero coefficients some
    let column := rationalAutomataColumn matrices final (word.drop last.val)
    have evaluate (i : Fin (word.length + 1)) : rationalAutomataOutput (rows i) column =
        rationalAutomataOutput (rationalAutomataRun matrices initial (word.take i.val ++ word.drop last.val)) final := by
      rw [rational_run_append]
      exact (rational_column_output matrices final (rows i) (word.drop last.val)).symm
    have collapsed := congrArg (fun row => rationalAutomataOutput row column) vanishes
    have zeroOutput : rationalAutomataOutput (fun (_ : Fin n) => 0) column = 0 := by
      simp [rationalAutomataOutput, rationalRowProduct, Rat.zero_mul, rat_rows_zero]
    rw [zeroOutput] at collapsed
    unfold rationalAutomataOutput at collapsed
    rw [rational_row_product_compose] at collapsed
    change rationalRowSum (fun i => coefficients i * rationalAutomataOutput (rows i) column) = 0 at collapsed
    have terms : (fun i => coefficients i * rationalAutomataOutput (rows i) column) =
        (fun i => if i = last then coefficients i * rationalAutomataOutput (rows i) column else 0) := by
      funext i
      by_cases same : i = last
      · simp [same]
      · by_cases earlier : i.val < last.val
        · simp [same, evaluate i, cross i last earlier, Rat.mul_zero]
        · have different : i.val ≠ last.val := fun equal => same (Fin.ext equal)
          have later : last.val < i.val := by omega
          simp [same, after i later, Rat.zero_mul]
    rw [terms, rat_rows_single, evaluate last, List.take_append_drop] at collapsed
    exact active ((Rat.mul_eq_zero.mp collapsed).resolve_right nonzero)
  exact rational_dimension_le rows independent

private theorem rational_prefix_suffix_shorter {Symbol : Type} (word : List Symbol)
    (i j : Fin (word.length + 1)) (earlier : i.val < j.val) :
    (word.take i.val ++ word.drop j.val).length < word.length := by
  have takeBound : i.val ≤ word.length := by have := i.isLt; omega
  simp only [List.length_append, List.length_take, List.length_drop]
  rw [Nat.min_eq_left takeBound]
  omega

theorem rational_shortest_nonzero_word_bound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (word : List Symbol) (nonzero : rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≠ 0)
    (minimal : ∀ earlier, earlier.length < word.length →
      rationalAutomataOutput (rationalAutomataRun matrices initial earlier) final = 0) :
    word.length < n := by
  apply rational_prefix_suffix_horizon matrices initial final word nonzero
  intro i j earlier
  exact minimal _ (rational_prefix_suffix_shorter word i j earlier)

theorem rational_finite_word_test_sound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (tested : ∀ word, word.length < n →
      rationalAutomataOutput (rationalAutomataRun matrices initial word) final = 0) :
    ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = 0 := by
  have byLength (size : Nat) : ∀ word, word.length = size →
      rationalAutomataOutput (rationalAutomataRun matrices initial word) final = 0 := by
    induction size using Nat.strongRecOn with
    | ind size previous =>
      intro word length
      by_cases quiet : rationalAutomataOutput (rationalAutomataRun matrices initial word) final = 0
      · exact quiet
      · have smaller (earlier : List Symbol) (before : earlier.length < word.length) :
            rationalAutomataOutput (rationalAutomataRun matrices initial earlier) final = 0 :=
          previous earlier.length (by omega) earlier rfl
        exact tested word (rational_shortest_nonzero_word_bound matrices initial final word quiet smaller)
  intro word
  exact byLength word.length word rfl

def rationalWordPrice {Symbol : Type} (fees : Symbol → Nat) (word : List Symbol) : Nat :=
  (word.map fees).sum

private theorem rational_word_price_append {Symbol : Type} (fees : Symbol → Nat)
    (left right : List Symbol) :
    rationalWordPrice fees (left ++ right) = rationalWordPrice fees left + rationalWordPrice fees right := by
  simp [rationalWordPrice, List.sum_append]

theorem rational_lex_cheapest_nonzero_word_bound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (fees : Symbol → Nat) (word : List Symbol)
    (nonzero : rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≠ 0)
    (minimal : ∀ other, rationalWordPrice fees other < rationalWordPrice fees word ∨
      (rationalWordPrice fees other = rationalWordPrice fees word ∧ other.length < word.length) →
      rationalAutomataOutput (rationalAutomataRun matrices initial other) final = 0) :
    word.length < n := by
  apply rational_prefix_suffix_horizon matrices initial final word nonzero
  intro i j earlier
  apply minimal
  have prefixBound : rationalWordPrice fees (word.take i.val) ≤ rationalWordPrice fees (word.take j.val) := by
    have first : (word.take j.val).take i.val = word.take i.val := by
      simp [List.take_take, Nat.min_eq_left (Nat.le_of_lt earlier)]
    have split := rational_word_price_append fees ((word.take j.val).take i.val) ((word.take j.val).drop i.val)
    rw [List.take_append_drop, first] at split
    omega
  have shorter := rational_prefix_suffix_shorter word i j earlier
  have full := rational_word_price_append fees (word.take j.val) (word.drop j.val)
  rw [List.take_append_drop] at full
  rw [rational_word_price_append]
  omega
