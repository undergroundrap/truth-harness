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

def ringScheduleCost {count length : Nat} (cost : Fin length → Fin count → Int) : Int :=
  (List.ofFn fun t => (List.ofFn (cost t)).sum).sum

def ringCostFloor {length : Nat} (count : Nat) (floor : Fin length → Int) : Int :=
  (List.ofFn fun t => (count : Int) * floor t).sum

theorem ring_schedule_cost_lower_bound {count length : Nat} (width : Int)
    (positions : Nat → Fin count → Int) (cost : Fin length → Fin count → Int)
    (floor : Fin length → Int) (surcharge : Int)
    (initial : RingOrder width (positions 0))
    (disjoint : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (changed : ¬ RingOrder width (positions length))
    (coversFloor : ∀ t i, floor t ≤ cost t i)
    (coversDeviation : ∀ t i,
      positions (t.val + 1) i ≠ positions t.val i % width →
      positions (t.val + 1) i ≠ (positions t.val i + 1) % width →
      floor t + surcharge ≤ cost t i) :
    ringCostFloor count floor + surcharge ≤ ringScheduleCost cost := by
  sorry

def forwardOffset (width anchor position : Int) : Int :=
  (position - anchor + width) % width

def SortedRingLabels {count : Nat} (width : Int) (positions : Fin (count + 1) → Int)
    (order : Fin (count + 1) → Fin (count + 1)) : Prop :=
  order 0 = 0 ∧ (∀ label, ∃ i, order i = label) ∧
    ∀ i j, i.val < j.val →
      forwardOffset width (positions 0) (positions (order i)) <
        forwardOffset width (positions 0) (positions (order j))

theorem relabeled_ring_endpoint_change {count : Nat} (width : Int)
    (sources targets : Fin (count + 1) → Int)
    (sourceOrder targetOrder : Fin (count + 1) → Fin (count + 1))
    (positive : 0 < width)
    (sourceRange : ∀ i, 0 ≤ sources i ∧ sources i < width)
    (targetRange : ∀ i, 0 ≤ targets i ∧ targets i < width)
    (sourceSorted : SortedRingLabels width sources sourceOrder)
    (targetSorted : SortedRingLabels width targets targetOrder)
    (different : sourceOrder ≠ targetOrder) :
    RingOrder width (fun i => sources (sourceOrder i)) ∧
      ¬ RingOrder width (fun i => targets (sourceOrder i)) := by
  sorry
