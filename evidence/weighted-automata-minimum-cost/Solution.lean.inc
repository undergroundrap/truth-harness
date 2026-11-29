
def rationalAutomataWordCost {Symbol : Type} (price : Symbol → Nat) : List Symbol → Nat
  | [] => 0
  | symbol :: rest => price symbol + rationalAutomataWordCost price rest

def rationalCostSupport {rank : Nat} (tag : Fin rank → Nat) (budget : Nat)
    (coordinate : Fin rank → Rat) : Prop :=
  ∀ i, budget < tag i → coordinate i = 0

theorem rational_automata_cost_span_sound {Symbol : Type} {n rank : Nat}
    (matrices : Symbol → Fin n → Fin n → Rat)
    (basis : Fin rank → Fin n → Rat) (coefficients : Symbol → Fin rank → Fin rank → Rat)
    (start final : Fin n → Rat) (startCoordinates : Fin rank → Rat)
    (price : Symbol → Nat) (tag : Fin rank → Nat) (limit : Nat)
    (initial : rationalRowProduct startCoordinates basis = start)
    (initialSupport : rationalCostSupport tag 0 startCoordinates)
    (closed : ∀ symbol i, tag i + price symbol < limit →
      rationalRowProduct (basis i) (matrices symbol) =
        rationalRowProduct (coefficients symbol i) basis)
    (tagged : ∀ symbol i, tag i + price symbol < limit →
      rationalCostSupport tag (tag i + price symbol) (coefficients symbol i))
    (invisible : ∀ i, rationalAutomataOutput (basis i) final = 0) :
    ∀ word, rationalAutomataWordCost price word < limit →
      rationalAutomataOutput (rationalAutomataRun matrices start word) final = 0 := by
  have step (symbol : Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate) (below : spent + price symbol < limit) :
      rationalRowProduct (rationalRowProduct coordinate basis) (matrices symbol) =
        rationalRowProduct (rationalRowProduct coordinate (coefficients symbol)) basis := by
    rw [rational_row_product_compose, rational_row_product_compose]
    funext column
    unfold rationalRowProduct
    apply congrArg (fun entries : Fin rank → Rat => rationalRowSum entries)
    funext i
    by_cases unavailable : spent < tag i
    · simp [support i unavailable, Rat.zero_mul]
    · have rowBelow : tag i + price symbol < limit := by omega
      have equal := congrFun (closed symbol i rowBelow) column
      exact congrArg (fun value : Rat => coordinate i * value) equal
  have nextSupport (symbol : Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate) (below : spent + price symbol < limit) :
      rationalCostSupport tag (spent + price symbol)
        (rationalRowProduct coordinate (coefficients symbol)) := by
    intro j tooHigh
    unfold rationalRowProduct
    have terms : (fun i => coordinate i * coefficients symbol i j) = (fun _ => 0) := by
      funext i
      by_cases unavailable : spent < tag i
      · simp [support i unavailable, Rat.zero_mul]
      · have rowBelow : tag i + price symbol < limit := by omega
        have exceeds : tag i + price symbol < tag j := by omega
        simp [tagged symbol i rowBelow j exceeds, Rat.mul_zero]
    rw [terms, rat_rows_zero]
  have output (coordinate : Fin rank → Rat) :
      rationalAutomataOutput (rationalRowProduct coordinate basis) final = 0 := by
    unfold rationalAutomataOutput
    rw [rational_row_product_compose]
    change rationalRowSum (fun i => coordinate i * rationalAutomataOutput (basis i) final) = 0
    simp [invisible, Rat.mul_zero, rat_rows_zero]
  have loop (word : List Symbol) (coordinate : Fin rank → Rat) (spent : Nat)
      (support : rationalCostSupport tag spent coordinate)
      (budget : spent + rationalAutomataWordCost price word < limit) :
      rationalAutomataOutput (rationalAutomataRun matrices (rationalRowProduct coordinate basis) word) final = 0 := by
    induction word generalizing coordinate spent with
    | nil => exact output coordinate
    | cons symbol rest after =>
      simp only [rationalAutomataRun]
      simp only [rationalAutomataWordCost] at budget
      have below : spent + price symbol < limit := by omega
      rw [step symbol coordinate spent support below]
      exact after _ _ (nextSupport symbol coordinate spent support below) (by omega)
  intro word budget
  rw [← initial]
  exact loop word startCoordinates 0 initialSupport (by simpa using budget)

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
  refine ⟨distinguishes, ?_⟩
  intro word different
  apply Nat.le_of_not_gt
  intro cheaper
  have positive : 0 < rationalAutomataWordCost price witness := by omega
  have seen := rational_automata_cost_span_sound
    (fun symbol => rationalPairMatrix (left symbol) (right symbol))
    basis coefficients (rationalPairRow x (fun i => -y i)) (rationalPairRow f g)
    startCoordinates price tag (rationalAutomataWordCost price witness)
    (initial positive) initialSupport closed tagged invisible word cheaper
  rw [rational_automata_signed_block_output] at seen
  let other := rationalAutomataOutput (rationalAutomataRun right y word) g
  change rationalAutomataOutput (rationalAutomataRun left x word) f + -other = 0 at seen
  have moved := congrArg (fun value : Rat => value + other) seen
  exact different (by
    simpa only [Rat.add_assoc, Rat.neg_add_cancel, Rat.add_zero, Rat.zero_add, other] using moved)
