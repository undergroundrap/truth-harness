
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
  sorry
