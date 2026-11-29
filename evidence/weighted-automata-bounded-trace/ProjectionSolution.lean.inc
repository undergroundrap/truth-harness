
theorem rational_reachable_observation_projection {Symbol : Type} {n rank : Nat}
    (candidate : Symbol → Fin n → Fin n → Rat) (reference : Symbol → Fin rank → Fin rank → Rat)
    (x z : Fin n → Rat) (y f : Fin rank → Rat)
    (pre tail : Fin rank → List Symbol) (inverse : Fin rank → Fin rank → Rat)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun candidate x word) z =
      rationalAutomataOutput (rationalAutomataRun reference y word) f)
    (right : rationalMatrixProduct
      (rationalHankel (fun word => rationalAutomataOutput (rationalAutomataRun reference y word) f) pre tail) inverse =
      rationalUnitRows rank) :
    ∃ projection : Fin n → Fin rank → Rat,
      (∀ word, rationalRowProduct (rationalAutomataRun candidate x word) projection =
        rationalAutomataRun reference y word) ∧
      (∀ target : Fin rank → Rat, ∃ weights : Fin rank → Rat,
        rationalRowProduct (rationalRowProduct weights (fun i => rationalAutomataRun candidate x (pre i)))
          projection = target) ∧
      (∀ (k : Nat) (inputs : Fin k → List Symbol) (weights : Fin k → Rat) (shift : List Symbol),
        let row := rationalRowProduct weights (fun i => rationalAutomataRun candidate x (inputs i))
        rationalRowProduct (rationalAutomataRun candidate row shift) projection =
          rationalAutomataRun reference (rationalRowProduct row projection) shift) := by
  let prefixes (i : Fin rank) := rationalAutomataRun reference y (pre i)
  let observe (i j : Fin rank) := rationalAutomataColumn reference f (tail j) i
  let candidateObserve (i : Fin n) (j : Fin rank) := rationalAutomataColumn candidate z (tail j) i
  let lift := rationalMatrixProduct observe inverse
  have hankel : rationalMatrixProduct prefixes observe =
      rationalHankel (fun word => rationalAutomataOutput (rationalAutomataRun reference y word) f) pre tail := by
    funext i j
    change rationalAutomataOutput (prefixes i) (rationalAutomataColumn reference f (tail j)) =
      rationalAutomataOutput (rationalAutomataRun reference y (pre i ++ tail j)) f
    rw [rational_run_append, rational_column_output reference f (prefixes i) (tail j)]
  have inverseRight : rationalMatrixProduct prefixes lift = rationalUnitRows rank := by
    unfold lift
    rw [← rational_matrix_product_assoc, hankel, right]
  have inverseLeft := rational_square_right_inverse prefixes lift inverseRight
  let projection := rationalMatrixProduct candidateObserve (rationalMatrixProduct inverse prefixes)
  have project (word : List Symbol) : rationalRowProduct (rationalAutomataRun candidate x word) projection =
      rationalAutomataRun reference y word := by
    have observed : rationalRowProduct (rationalAutomataRun candidate x word) candidateObserve =
        rationalRowProduct (rationalAutomataRun reference y word) observe := by
      funext j
      have equal := agrees (word ++ tail j)
      rw [rational_run_append candidate, rational_run_append reference,
        rational_column_output candidate z (rationalAutomataRun candidate x word) (tail j),
        rational_column_output reference f (rationalAutomataRun reference y word) (tail j)] at equal
      exact equal
    change rationalRowProduct (rationalAutomataRun candidate x word)
      (fun i => rationalRowProduct (candidateObserve i) (rationalMatrixProduct inverse prefixes)) = _
    rw [← rational_row_product_compose, observed, rational_row_product_compose]
    change rationalRowProduct (rationalAutomataRun reference y word)
      (rationalMatrixProduct observe (rationalMatrixProduct inverse prefixes)) = _
    rw [← rational_matrix_product_assoc]
    change rationalRowProduct (rationalAutomataRun reference y word) (rationalMatrixProduct lift prefixes) = _
    rw [inverseLeft, rational_unit_product]
  refine ⟨projection, project, ?_, ?_⟩
  · intro target
    refine ⟨rationalRowProduct target lift, ?_⟩
    rw [rational_row_product_compose]
    simp only [project]
    change rationalRowProduct (rationalRowProduct target lift) prefixes = _
    rw [rational_row_product_compose]
    change rationalRowProduct target (rationalMatrixProduct lift prefixes) = _
    rw [inverseLeft, rational_unit_product]
  · intro k inputs weights shift
    dsimp only
    rw [← rational_word_matrix_run candidate, ← rational_word_matrix_run reference]
    rw [rational_row_product_compose, rational_row_product_compose,
      rational_row_product_compose, rational_row_product_compose]
    have equal (i : Fin k) :
        rationalRowProduct (rationalRowProduct (rationalAutomataRun candidate x (inputs i))
          (rationalWordMatrix candidate shift)) projection =
          rationalRowProduct (rationalRowProduct (rationalAutomataRun candidate x (inputs i)) projection)
            (rationalWordMatrix reference shift) := by
      rw [rational_word_matrix_run, ← rational_run_append, project, project,
        rational_word_matrix_run, rational_run_append]
    apply congrArg (rationalRowProduct weights)
    funext i
    simpa only [rational_row_product_compose] using equal i
