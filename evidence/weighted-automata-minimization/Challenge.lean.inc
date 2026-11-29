
def rationalHankel {Symbol : Type} {rank : Nat} (series : List Symbol → Rat)
    (pre tail : Fin rank → List Symbol) : Fin rank → Fin rank → Rat :=
  fun i j => series (pre i ++ tail j)

def rationalUnitRows (n : Nat) : Fin n → Fin n → Rat :=
  fun i j => if i = j then 1 else 0

theorem rational_automata_hankel_lower_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol)
    (inverse : Fin rank → Fin rank → Rat)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word)
    (rightInverse : (fun i => rationalRowProduct (rationalHankel series pre tail i) inverse) =
      rationalUnitRows rank) :
    rank ≤ n := by
  sorry
