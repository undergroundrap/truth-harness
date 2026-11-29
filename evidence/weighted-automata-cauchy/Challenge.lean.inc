
def rationalAddRow {n : Nat} (left right : Fin n → Rat) : Fin n → Rat :=
  fun i => left i + right i

def rationalScaleRow {n : Nat} (scale : Rat) (row : Fin n → Rat) : Fin n → Rat :=
  fun i => scale * row i

def rationalConcatMatrix {n m : Nat}
    (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat)
    (leftFinal : Fin n → Rat) (rightStart : Fin m → Rat) : Fin (n + m) → Fin (n + m) → Rat :=
  Fin.addCases
    (fun i => rationalPairRow (left i)
      (rationalScaleRow (rationalAutomataOutput (left i) leftFinal) rightStart))
    (fun i => rationalPairRow (fun _ => 0) (right i))

def rationalConvolution {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (leftFinal : Fin n → Rat) (rightStart rightFinal : Fin m → Rat) :
    (Fin n → Rat) → List Symbol → Rat
  | row, [] => rationalAutomataOutput row leftFinal * rationalAutomataOutput rightStart rightFinal
  | row, letter :: rest =>
    rationalAutomataOutput row leftFinal *
      rationalAutomataOutput (rationalAutomataRun right rightStart (letter :: rest)) rightFinal +
    rationalConvolution left right leftFinal rightStart rightFinal
      (rationalRowProduct row (left letter)) rest

theorem rational_automata_expression_operators {Symbol : Type} {n m : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x leftFinal : Fin n → Rat) (y rightFinal : Fin m → Rat) :
    (∀ word, rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalPairMatrix (left a) (right a)) (rationalPairRow x y) word)
      (rationalPairRow leftFinal rightFinal) =
      rationalAutomataOutput (rationalAutomataRun left x word) leftFinal +
        rationalAutomataOutput (rationalAutomataRun right y word) rightFinal) ∧
    (∀ word, rationalAutomataOutput
      (rationalAutomataRun (fun a => rationalConcatMatrix (left a) (right a) leftFinal y)
        (rationalPairRow x (rationalScaleRow (rationalAutomataOutput x leftFinal) y)) word)
      (rationalPairRow (fun _ => 0) rightFinal) =
        rationalConvolution left right leftFinal y rightFinal x word) := by
  sorry
