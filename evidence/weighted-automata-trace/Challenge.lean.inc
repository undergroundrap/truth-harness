
def rationalMatrixProduct {n m r : Nat} (left : Fin n → Fin m → Rat) (right : Fin m → Fin r → Rat) :
    Fin n → Fin r → Rat :=
  fun i => rationalRowProduct (left i) right

def rationalTrace {n : Nat} (matrix : Fin n → Fin n → Rat) : Rat :=
  rationalRowSum (fun i => matrix i i)

theorem rational_automata_trace_state_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol) (rowScale : Fin rank → Rat)
    (mn : ∀ a i j, 0 ≤ matrices a i j) (initialNonnegative : ∀ i, 0 ≤ initial i)
    (finalNonnegative : ∀ i, 0 ≤ final i) (scaleNonnegative : ∀ i, 0 ≤ rowScale i)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word) :
    let H : Fin rank → Fin rank → Rat := fun i j => rowScale i * rationalHankel series pre tail i j
    rationalTrace H * rationalTrace H ≤ (n : Rat) * rationalTrace (rationalMatrixProduct H H) := by
  sorry
