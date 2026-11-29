import Std

inductive OwnedSuffix (owns : Nat → Nat → Int → Prop) : Nat → Nat → Int → Type where
  | stop (vertex : Nat) : OwnedSuffix owns vertex vertex 0
  | step {source next target : Nat} {arcCost tailCost : Int}
      (eligible : owns source next arcCost) (tail : OwnedSuffix owns next target tailCost) :
      OwnedSuffix owns source target (arcCost + tailCost)

def suffixReduced (original atStart atEnd : Int) : Int :=
  original + atEnd - atStart

theorem three_suffix_guard_equivalence
    (cost0 cost1 cost2 bound0 bound1 bound2 current0 current1 current2 cap : Int) :
    suffixReduced cost0 bound0 current0 + suffixReduced cost1 bound1 current1 +
      suffixReduced cost2 bound2 current2 ≤ cap - (bound0 + bound1 + bound2) ↔
    cost0 + cost1 + cost2 + (current0 + current1 + current2) ≤ cap := by
  sorry

theorem three_suffix_guard_dominates
    (potential : Nat → Int) (owns0 owns1 owns2 : Nat → Nat → Int → Prop)
    (eligible0 : ∀ u v cost, owns0 u v cost → 0 ≤ cost + potential u - potential v)
    (eligible1 : ∀ u v cost, owns1 u v cost → 0 ≤ cost + potential u - potential v)
    (eligible2 : ∀ u v cost, owns2 u v cost → 0 ≤ cost + potential u - potential v)
    {here0 here1 here2 end0 end1 end2 : Nat} {remaining0 remaining1 remaining2 : Int}
    (tail0 : OwnedSuffix owns0 here0 end0 remaining0)
    (tail1 : OwnedSuffix owns1 here1 end1 remaining1)
    (tail2 : OwnedSuffix owns2 here2 end2 remaining2)
    (paid cap : Int) (keep : paid + remaining0 + remaining1 + remaining2 ≤ cap) :
    paid + (potential end0 - potential here0) + (potential end1 - potential here1) +
      (potential end2 - potential here2) ≤ cap := by
  sorry
