
def rationalShiftedHankel {Symbol : Type} {rank : Nat} (series : List Symbol → Rat)
    (pre tail : Fin rank → List Symbol) (word : List Symbol) : Fin rank → Fin rank → Rat :=
  fun i j => series (pre i ++ word ++ tail j)

theorem rational_automata_shifted_trace_nonnegative {Symbol : Type} {rank : Nat}
    (matrices : Symbol → Fin rank → Fin rank → Rat) (initial final : Fin rank → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol) (word : List Symbol)
    (inverse : Fin rank → Fin rank → Rat)
    (nonnegative : ∀ symbol i j, 0 ≤ matrices symbol i j)
    (agrees : ∀ input, rationalAutomataOutput (rationalAutomataRun matrices initial input) final = series input)
    (rightInverse : rationalMatrixProduct (rationalHankel series pre tail) inverse = rationalUnitRows rank) :
    0 ≤ rationalTrace (rationalMatrixProduct (rationalShiftedHankel series pre tail word) inverse) := by
  sorry
