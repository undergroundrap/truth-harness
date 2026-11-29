import Std

def UnitStep (step : Int) : Prop := 0 ≤ step ∧ step ≤ 1

-- The tuple order fixes the labels. Lifts can cross the zero of the ring.
def RingOrder {count : Nat} (width : Int) (positions : Fin count → Int) : Prop :=
  0 < width ∧ ∃ lift : Fin count → Int,
    (∀ i, positions i = lift i % width) ∧
    (∀ i j, i.val < j.val → lift i < lift j ∧ lift j < lift i + width)

theorem requires_ring_deviation {count : Nat} (width : Int) (length : Nat)
    (positions : Nat → Fin count → Int)
    (initial : RingOrder width (positions 0))
    (disjoint : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (changed : ¬ RingOrder width (positions length)) :
    ∃ t, t < length ∧ ∃ i,
      positions (t + 1) i ≠ positions t i % width ∧
      positions (t + 1) i ≠ (positions t i + 1) % width := by
  sorry
