
theorem rational_shortest_nonzero_word_bound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (word : List Symbol) (nonzero : rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≠ 0)
    (minimal : ∀ earlier, earlier.length < word.length →
      rationalAutomataOutput (rationalAutomataRun matrices initial earlier) final = 0) :
    word.length < n := by
  sorry

def rationalWordPrice {Symbol : Type} (fees : Symbol → Nat) (word : List Symbol) : Nat :=
  (word.map fees).sum

theorem rational_lex_cheapest_nonzero_word_bound {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat)
    (fees : Symbol → Nat) (word : List Symbol)
    (nonzero : rationalAutomataOutput (rationalAutomataRun matrices initial word) final ≠ 0)
    (minimal : ∀ other, rationalWordPrice fees other < rationalWordPrice fees word ∨
      (rationalWordPrice fees other = rationalWordPrice fees word ∧ other.length < word.length) →
      rationalAutomataOutput (rationalAutomataRun matrices initial other) final = 0) :
    word.length < n := by
  sorry
