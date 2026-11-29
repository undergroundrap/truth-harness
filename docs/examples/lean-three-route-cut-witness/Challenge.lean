import Std

inductive ForwardWalk : Nat → Nat → Type where
  | stop (vertex : Nat) : ForwardWalk vertex vertex
  | hop {source next target : Nat} (advance : source < next)
      (tail : ForwardWalk next target) : ForwardWalk source target

def crossingCount (cut : Nat) {source target : Nat} : ForwardWalk source target → Nat
  | .stop _ => 0
  | .hop (source := u) (next := v) _ tail =>
    (if u ≤ cut ∧ cut < v then 1 else 0) + crossingCount cut tail

theorem monotone_cut_crossing_count (cut : Nat) {source target : Nat} (route : ForwardWalk source target) :
    crossingCount cut route = if source ≤ cut ∧ cut < target then 1 else 0 := by
  sorry

theorem cut_choice_partition {Choice : Type} (witnesses : List Choice) (onLeft : Choice → Bool) :
    (witnesses.filter onLeft).length + (witnesses.filter (fun choice => !(onLeft choice))).length =
      witnesses.length := by
  sorry
