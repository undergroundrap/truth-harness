
def rationalNonnegativeSeparation {rank : Nat} (H : Fin rank → Fin rank → Rat) : Prop :=
  (∀ i, 0 < H i i) ∧
  ∀ i j, i ≠ j →
    (((rank - 1 : Nat) : Rat) * ((rank - 1 : Nat) : Rat)) * (H i j * H j i) < H i i * H j j

theorem rational_automata_nonnegative_state_bound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (series : List Symbol → Rat) (pre tail : Fin rank → List Symbol)
    (mn : ∀ a i j, 0 ≤ matrices a i j) (initialNonnegative : ∀ i, 0 ≤ initial i)
    (finalNonnegative : ∀ i, 0 ≤ final i)
    (agrees : ∀ word, rationalAutomataOutput (rationalAutomataRun matrices initial word) final = series word)
    (separated : rationalNonnegativeSeparation (rationalHankel series pre tail)) : rank ≤ n := by
  sorry
