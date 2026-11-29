
def rationalFeedbackMatrix {n : Nat} (matrix : Fin n → Fin n → Rat) (start final : Fin n → Rat) :
    Fin n → Fin n → Rat :=
  fun i j => matrix i j + rationalAutomataOutput (matrix i) final * start j

def rationalStarChunks {Symbol : Type} (coefficient : List Symbol → Rat) :
    List Symbol → List Symbol → Rat
  | seen, [] => coefficient seen
  | seen, letter :: rest =>
    let next := seen ++ [letter]
    rationalStarChunks coefficient next rest +
      match rest with
      | [] => 0
      | _ :: _ => coefficient next * rationalStarChunks coefficient [] rest

def rationalStarCoefficient {Symbol : Type} (coefficient : List Symbol → Rat) : List Symbol → Rat
  | [] => 1
  | letter :: rest => rationalStarChunks coefficient [] (letter :: rest)

private theorem rational_feedback_step {n : Nat} (matrix : Fin n → Fin n → Rat)
    (start final row : Fin n → Rat) :
    rationalRowProduct row (rationalFeedbackMatrix matrix start final) =
      rationalAddRow (rationalRowProduct row matrix)
        (rationalScaleRow (rationalAutomataOutput (rationalRowProduct row matrix) final) start) := by
  funext j
  unfold rationalFeedbackMatrix rationalAddRow rationalScaleRow
  have compose := congrFun (rational_row_product_compose row matrix (fun i (_ : Fin 1) => final i)) 0
  change rationalAutomataOutput (rationalRowProduct row matrix) final =
    rationalRowSum (fun i => row i * rationalAutomataOutput (matrix i) final) at compose
  change rationalRowSum (fun i => row i * (matrix i j + rationalAutomataOutput (matrix i) final * start j)) =
    rationalRowSum (fun i => row i * matrix i j) +
      rationalAutomataOutput (rationalRowProduct row matrix) final * start j
  simp only [Rat.mul_add, rat_rows_add]
  rw [compose]
  congr 1
  simp only [← Rat.mul_assoc, rat_rows_right_mul]

private theorem rational_star_run_append {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start : Fin n → Rat) (before after : List Symbol) :
    rationalAutomataRun matrices start (before ++ after) =
      rationalAutomataRun matrices (rationalAutomataRun matrices start before) after := by
  induction before generalizing start with
  | nil => rfl
  | cons letter rest previous => exact previous (rationalRowProduct start (matrices letter))

private theorem rational_star_feedback_correct {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start final : Fin n → Rat)
    (proper : rationalAutomataOutput start final = 0) (seen remaining : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalFeedbackMatrix (matrices a) start final)
        (rationalAutomataRun matrices start seen) remaining) final =
    rationalStarChunks (fun word => rationalAutomataOutput (rationalAutomataRun matrices start word) final)
      seen remaining := by
  induction remaining generalizing seen with
  | nil => rfl
  | cons a rest previous =>
    have step : rationalAutomataRun matrices start (seen ++ [a]) =
        rationalRowProduct (rationalAutomataRun matrices start seen) (matrices a) := by
      rw [rational_star_run_append]
      rfl
    simp only [rationalAutomataRun]
    rw [rational_feedback_step, ← step, rational_run_add_row, rational_run_scale_row,
      rational_output_add_row, rational_output_scale_row, previous]
    change rationalStarChunks _ (seen ++ [a]) rest +
      rationalAutomataOutput (rationalAutomataRun matrices start (seen ++ [a])) final *
        rationalAutomataOutput
          (rationalAutomataRun (fun a => rationalFeedbackMatrix (matrices a) start final)
            (rationalAutomataRun matrices start []) rest) final = _
    rw [previous []]
    cases rest with
    | nil => simp [rationalStarChunks, rationalAutomataRun, proper, Rat.mul_zero]
    | cons b tail => rfl

theorem rational_automata_proper_star {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (start final : Fin n → Rat)
    (proper : rationalAutomataOutput start final = 0) :
    ∀ word, rationalAutomataOutput
      (rationalAutomataRun
        (fun a => rationalPairMatrix (rationalFeedbackMatrix (matrices a) start final)
          (fun (_ _ : Fin 1) => 0))
        (rationalPairRow start (fun (_ : Fin 1) => 1)) word)
      (rationalPairRow final (fun (_ : Fin 1) => 1)) =
    rationalStarCoefficient
      (fun w => rationalAutomataOutput (rationalAutomataRun matrices start w) final) word := by
  intro word
  rw [rational_automata_sum]
  have zeroRow (row : Fin 1 → Rat) :
      rationalRowProduct row (fun (_ _ : Fin 1) => 0) = (fun _ => 0) := by
    funext i
    simp [rationalRowProduct, Rat.mul_zero, rat_rows_zero]
  have staysZero (w : List Symbol) :
      rationalAutomataRun (fun _ => (fun (_ _ : Fin 1) => 0)) (fun _ => 0) w = (fun _ => 0) := by
    induction w with
    | nil => rfl
    | cons a rest previous =>
      simp only [rationalAutomataRun, zeroRow]
      exact previous
  cases word with
  | nil =>
    simp only [rationalStarCoefficient, rationalAutomataRun, proper, Rat.zero_add]
    simp [rationalAutomataOutput, rationalRowProduct, rationalRowSum, Rat.mul_one, Rat.add_zero]
  | cons a rest =>
    have exactFeedback := rational_star_feedback_correct matrices start final proper [] (a :: rest)
    have emptyModule :
        rationalAutomataRun (fun _ => (fun (_ _ : Fin 1) => 0)) (fun (_ : Fin 1) => 1) (a :: rest) =
          (fun _ => 0) := by
      simp only [rationalAutomataRun, zeroRow, staysZero]
    rw [emptyModule]
    have emptyOutput : rationalAutomataOutput (fun (_ : Fin 1) => 0) (fun _ => 1) = 0 := by
      simp [rationalAutomataOutput, rationalRowProduct, rat_rows_zero]
    rw [emptyOutput, Rat.add_zero]
    exact exactFeedback
