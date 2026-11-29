
def rationalAutomataWordCost {Symbol : Type} (price : Symbol → Nat) : List Symbol → Nat
  | [] => 0
  | symbol :: rest => price symbol + rationalAutomataWordCost price rest

def rationalCostSupport {rank : Nat} (tag : Fin rank → Nat) (budget : Nat)
    (coordinate : Fin rank → Rat) : Prop :=
  ∀ i, budget < tag i → coordinate i = 0

theorem rational_weighted_automata_minimum_cost {Symbol : Type} {n m rank : Nat}
    (left : Symbol → Fin n → Fin n → Rat) (right : Symbol → Fin m → Fin m → Rat)
    (x f : Fin n → Rat) (y g : Fin m → Rat)
    (basis : Fin rank → Fin (n + m) → Rat)
    (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (startCoordinates : Fin rank → Rat)
    (price : Symbol → Nat) (tag : Fin rank → Nat) (witness : List Symbol)
    (initial : 0 < rationalAutomataWordCost price witness →
      rationalRowProduct startCoordinates basis = rationalPairRow x (fun i => -y i))
    (initialSupport : rationalCostSupport tag 0 startCoordinates)
    (closed : ∀ symbol i, tag i + price symbol < rationalAutomataWordCost price witness →
      rationalRowProduct (basis i) (rationalPairMatrix (left symbol) (right symbol)) =
        rationalRowProduct (coefficients symbol i) basis)
    (tagged : ∀ symbol i, tag i + price symbol < rationalAutomataWordCost price witness →
      rationalCostSupport tag (tag i + price symbol) (coefficients symbol i))
    (invisible : ∀ i, rationalAutomataOutput (basis i) (rationalPairRow f g) = 0)
    (distinguishes : rationalAutomataOutput (rationalAutomataRun left x witness) f ≠
      rationalAutomataOutput (rationalAutomataRun right y witness) g) :
    (rationalAutomataOutput (rationalAutomataRun left x witness) f ≠
      rationalAutomataOutput (rationalAutomataRun right y witness) g) ∧
    ∀ word, rationalAutomataOutput (rationalAutomataRun left x word) f ≠
      rationalAutomataOutput (rationalAutomataRun right y word) g →
      rationalAutomataWordCost price witness ≤ rationalAutomataWordCost price word := by
  sorry
