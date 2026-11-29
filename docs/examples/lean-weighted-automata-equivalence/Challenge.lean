import Std

def rationalRowSum {n : Nat} (entry : Fin n → Rat) : Rat :=
  (List.ofFn entry).sum

def rationalRowProduct {n m : Nat} (row : Fin n → Rat) (matrix : Fin n → Fin m → Rat) : Fin m → Rat :=
  fun column => rationalRowSum fun index => row index * matrix index column

def rationalAutomataOutput {n : Nat} (row final : Fin n → Rat) : Rat :=
  rationalRowProduct row (fun index (_ : Fin 1) => final index) 0

def rationalAutomataRun {Symbol : Type} {n : Nat} (transitions : Symbol → Fin n → Fin n → Rat) :
    (Fin n → Rat) → List Symbol → (Fin n → Rat)
  | row, [] => row
  | row, symbol :: rest => rationalAutomataRun transitions (rationalRowProduct row (transitions symbol)) rest

def rationalPairRow {n m : Nat} (left : Fin n → Rat) (right : Fin m → Rat) : Fin (n + m) → Rat :=
  Fin.addCases left right

def rationalPairMatrix {n m : Nat} (left : Fin n → Fin n → Rat) (right : Fin m → Fin m → Rat) :
    Fin (n + m) → Fin (n + m) → Rat :=
  Fin.addCases
    (fun i => rationalPairRow (left i) (fun _ => 0))
    (fun j => rationalPairRow (fun _ => 0) (right j))

theorem rational_weighted_automata_equivalent {Symbol : Type} {n m rank : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x f : Fin n → Rat) (y g : Fin m → Rat)
    (basis : Fin rank → Fin (n + m) → Rat)
    (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (startCoordinates : Fin rank → Rat)
    (initial : rationalRowProduct startCoordinates basis = rationalPairRow x (fun i => -y i))
    (closed : ∀ symbol i, rationalRowProduct (basis i) (rationalPairMatrix (left symbol) (right symbol)) =
      rationalRowProduct (coefficients symbol i) basis)
    (invisible : ∀ i, rationalAutomataOutput (basis i) (rationalPairRow f g) = 0) :
    ∀ word, rationalAutomataOutput (rationalAutomataRun left x word) f =
      rationalAutomataOutput (rationalAutomataRun right y word) g := by
  sorry
