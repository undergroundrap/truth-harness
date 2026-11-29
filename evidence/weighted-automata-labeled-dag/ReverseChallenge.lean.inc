
theorem rational_automata_reverse_words {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat) (word : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun a i j => matrices a j i) final word.reverse) initial =
    rationalAutomataOutput (rationalAutomataRun matrices initial word) final := by
  sorry
