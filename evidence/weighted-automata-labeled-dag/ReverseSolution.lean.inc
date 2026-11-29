
theorem rational_automata_reverse_words {Symbol : Type} {n : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat) (initial final : Fin n → Rat) (word : List Symbol) :
    rationalAutomataOutput
      (rationalAutomataRun (fun a i j => matrices a j i) final word.reverse) initial =
    rationalAutomataOutput (rationalAutomataRun matrices initial word) final := by
  have reverseRun (input : List Symbol) :
      rationalAutomataRun (fun a i j => matrices a j i) final input.reverse =
        rationalAutomataColumn matrices final input := by
    induction input with
    | nil => rfl
    | cons a rest previous =>
      rw [List.reverse_cons, rational_run_append, previous]
      funext i
      change rationalRowSum (fun j => rationalAutomataColumn matrices final rest j * matrices a i j) =
        rationalRowSum (fun j => matrices a i j * rationalAutomataColumn matrices final rest j)
      exact congrArg rationalRowSum (funext fun j => Rat.mul_comm _ _)
  rw [reverseRun, rational_column_output]
  exact congrArg rationalRowSum (funext fun j => Rat.mul_comm _ _)
