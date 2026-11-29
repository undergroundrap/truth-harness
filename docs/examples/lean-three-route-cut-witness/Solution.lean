import Std

inductive ForwardWalk : Nat → Nat → Type where
  | stop (vertex : Nat) : ForwardWalk vertex vertex
  | hop {source next target : Nat} (advance : source < next)
      (tail : ForwardWalk next target) : ForwardWalk source target

def crossingCount (cut : Nat) {source target : Nat} : ForwardWalk source target → Nat
  | .stop _ => 0
  | .hop (source := u) (next := v) _ tail =>
    (if u ≤ cut ∧ cut < v then 1 else 0) + crossingCount cut tail

private theorem forward_endpoints {source target : Nat} (route : ForwardWalk source target) : source ≤ target := by
  induction route with
  | stop vertex => exact Nat.le_refl vertex
  | hop advance _ prior => exact Nat.le_trans (Nat.le_of_lt advance) prior

theorem monotone_cut_crossing_count (cut : Nat) {source target : Nat} (route : ForwardWalk source target) :
    crossingCount cut route = if source ≤ cut ∧ cut < target then 1 else 0 := by
  induction route with
  | stop vertex =>
    have noCrossing : ¬ (vertex ≤ cut ∧ cut < vertex) := by omega
    simp [crossingCount, noCrossing]
  | @hop source next target advance tail prior =>
    have ordered := forward_endpoints tail
    simp only [crossingCount, prior]
    by_cases sourceLow : source ≤ cut
    · by_cases nextLow : next ≤ cut
      · have notAcross : ¬ cut < next := by omega
        simp [sourceLow, nextLow, notAcross]
      · have across : cut < next := by omega
        have targetHigh : cut < target := Nat.lt_of_lt_of_le across ordered
        simp [sourceLow, nextLow, across, targetHigh]
    · have nextHigh : ¬ next ≤ cut := by omega
      simp [sourceLow, nextHigh]

theorem cut_choice_partition {Choice : Type} (witnesses : List Choice) (onLeft : Choice → Bool) :
    (witnesses.filter onLeft).length + (witnesses.filter (fun choice => !(onLeft choice))).length =
      witnesses.length := by
  induction witnesses with
  | nil => rfl
  | cons chosen rest prior =>
    cases side : onLeft chosen <;> simp [side] <;> omega
