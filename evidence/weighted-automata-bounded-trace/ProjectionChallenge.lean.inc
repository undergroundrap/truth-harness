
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
  sorry
