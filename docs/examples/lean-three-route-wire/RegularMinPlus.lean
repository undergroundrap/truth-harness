import Std

def rwMinFinite (a b : Option Int) : Option Int :=
  match a, b with
  | none, other | other, none => other
  | some x, some y => some (min x y)

def rwCostAtMost (value : Option Int) (limit : Int) : Prop :=
  ∃ cost, value = some cost ∧ cost ≤ limit

private theorem rw_min_finite_at_most (a b : Option Int) (limit : Int) :
    rwCostAtMost (rwMinFinite a b) limit ↔ rwCostAtMost a limit ∨ rwCostAtMost b limit := by
  cases a <;> cases b <;> simp [rwMinFinite, rwCostAtMost, Int.min_def]
  split <;> omega

private theorem rw_add_cost_at_most (base : Option Int) (amount limit : Int) :
    rwCostAtMost (base.map (amount + ·)) limit ↔ rwCostAtMost base (limit - amount) := by
  cases base <;> simp [rwCostAtMost] <;> omega

def rwCostRow {State : Type} (move : List (State × Int)) (next : State → Option Int) : Option Int :=
  move.foldr (fun entry result => rwMinFinite ((next entry.1).map (entry.2 + ·)) result) none

private theorem rw_cost_row_at_most {State : Type} (moves : List (State × Int))
    (next : State → Option Int) (limit : Int) :
    rwCostAtMost (rwCostRow moves next) limit ↔
      ∃ entry, entry ∈ moves ∧ rwCostAtMost (next entry.1) (limit - entry.2) := by
  induction moves with
  | nil => simp [rwCostRow, rwCostAtMost]
  | cons entry rest ih =>
    change rwCostAtMost (rwMinFinite ((next entry.1).map (entry.2 + ·)) (rwCostRow rest next)) limit ↔ _
    rw [rw_min_finite_at_most, rw_add_cost_at_most, ih]
    constructor
    · rintro (current | ⟨pivot, present, later⟩)
      · exact ⟨entry, by simp, current⟩
      · exact ⟨pivot, List.mem_cons_of_mem _ present, later⟩
    · rintro ⟨pivot, present, value⟩
      cases List.mem_cons.mp present with
      | inl same => subst pivot; exact Or.inl value
      | inr later => exact Or.inr ⟨pivot, later, value⟩

def rwMinSuffix {State : Type} (finish : State → Option Int) :
    List (State → List (State × Int)) → State → Option Int
  | [], state => finish state
  | moves :: rest, state => rwCostRow (moves state) (rwMinSuffix finish rest)

inductive RWAcceptedSuffix {State : Type} (finish : State → Option Int) :
    List (State → List (State × Int)) → State → Int → Prop where
  | stop {state : State} {cost : Int} : finish state = some cost → RWAcceptedSuffix finish [] state cost
  | step {moves : State → List (State × Int)} {rest : List (State → List (State × Int))}
      {state next : State} {charge cost : Int} : (next, charge) ∈ moves state →
      RWAcceptedSuffix finish rest next cost → RWAcceptedSuffix finish (moves :: rest) state (charge + cost)

theorem rw_min_suffix_exact {State : Type} (finish : State → Option Int)
    (stages : List (State → List (State × Int))) (state : State) (limit : Int) :
    rwCostAtMost (rwMinSuffix finish stages state) limit ↔
      ∃ cost, RWAcceptedSuffix finish stages state cost ∧ cost ≤ limit := by
  induction stages generalizing state limit with
  | nil =>
    constructor
    · rintro ⟨cost, accepted, capped⟩
      exact ⟨cost, .stop accepted, capped⟩
    · rintro ⟨cost, accepted, capped⟩
      cases accepted with
      | stop terminal => exact ⟨cost, terminal, capped⟩
  | cons moves rest ih =>
    unfold rwMinSuffix
    rw [rw_cost_row_at_most]
    constructor
    · rintro ⟨⟨next, charge⟩, member, viable⟩
      obtain ⟨cost, route, bound⟩ := (ih next (limit - charge)).1 viable
      exact ⟨charge + cost, .step member route, by omega⟩
    · rintro ⟨cost, route, capped⟩
      cases route with
      | @step _ _ _ next charge remaining member suffix =>
        exact ⟨(next, charge), member, (ih next (limit - charge)).2 ⟨remaining, suffix, by omega⟩⟩

def rwBellmanCheck {n : Nat} (finish : Fin n → Option Int) :
    List (Fin n → List (Fin n × Int)) → List (Fin n → Option Int) → Bool
  | [], [layer] => (List.finRange n).all fun state => decide (layer state = finish state)
  | moves :: rest, layer :: next :: tail =>
    (List.finRange n).all (fun state => decide (layer state = rwCostRow (moves state) next)) &&
      rwBellmanCheck finish rest (next :: tail)
  | _, _ => false

theorem rw_checked_bellman_value {n : Nat} (finish : Fin n → Option Int)
    (stages : List (Fin n → List (Fin n × Int))) (layer : Fin n → Option Int)
    (later : List (Fin n → Option Int)) (checked : rwBellmanCheck finish stages (layer :: later) = true)
    (state : Fin n) : layer state = rwMinSuffix finish stages state := by
  induction stages generalizing layer later state with
  | nil =>
    cases later with
    | nil =>
      exact of_decide_eq_true (List.all_eq_true.mp checked state (List.mem_finRange state))
    | cons next rest => simp [rwBellmanCheck] at checked
  | cons moves rest ih =>
    cases later with
    | nil => simp [rwBellmanCheck] at checked
    | cons next tail =>
      change ((List.finRange n).all (fun pos => decide (layer pos = rwCostRow (moves pos) next)) &&
        rwBellmanCheck finish rest (next :: tail)) = true at checked
      simp only [Bool.and_eq_true] at checked
      obtain ⟨first, remaining⟩ := checked
      have update := of_decide_eq_true (List.all_eq_true.mp first state (List.mem_finRange state))
      have following : next = rwMinSuffix finish rest := funext fun pos => ih next tail remaining pos
      simpa [rwMinSuffix, following] using update

theorem rw_eight_block_weighted_floor (f0 f1 f2 surcharge : Nat)
    (bounded : f0 ≤ 8 ∧ f1 ≤ 8 ∧ f2 ≤ 8) (someFallback : 8 ≤ f0 + f1 + f2)
    (residues : f0 % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0)
    (lowestThree : 3 ≤ f1 → 5 ≤ surcharge) : 23 ≤ f0 + 4 * f1 + 7 * f2 + surcharge := by
  omega
