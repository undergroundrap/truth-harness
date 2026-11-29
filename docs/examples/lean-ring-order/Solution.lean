import Std

def UnitStep (step : Int) : Prop := 0 ≤ step ∧ step ≤ 1

theorem preserves_adjacent_lift (left right dl dr : Int)
    (before : left < right) (moveLeft : UnitStep dl) (moveRight : UnitStep dr)
    (distinct : left + dl ≠ right + dr) : left + dl < right + dr := by
  unfold UnitStep at moveLeft moveRight
  omega

-- The tuple order fixes the labels. Lifts can cross the zero of the ring.
def RingOrder {count : Nat} (width : Int) (positions : Fin count → Int) : Prop :=
  0 < width ∧ ∃ lift : Fin count → Int,
    (∀ i, positions i = lift i % width) ∧
    (∀ i j, i.val < j.val → lift i < lift j ∧ lift j < lift i + width)

theorem preserves_ring_step {count : Nat} {width : Int}
    {before after steps : Fin count → Int}
    (ordered : RingOrder width before)
    (moves : ∀ i, after i = (before i + steps i) % width)
    (disjoint : ∀ i j, i ≠ j → after i ≠ after j)
    (unit : ∀ i, UnitStep (steps i)) :
    RingOrder width after := by
  obtain ⟨positive, lift, lifted, order⟩ := ordered
  have newLift (i) : after i = (lift i + steps i) % width := by
    rw [moves i, lifted i]
    rw [Int.add_emod (lift i % width), Int.emod_emod, ← Int.add_emod]
  refine ⟨positive, fun i => lift i + steps i, newLift, ?_⟩
  intro i j beforePair
  have different : i ≠ j := by
    intro same
    subst j
    exact Nat.lt_irrefl _ beforePair
  obtain ⟨inOrder, withinRing⟩ := order i j beforePair
  have liftDifferent : lift i + steps i ≠ lift j + steps j := by
    intro equal
    apply disjoint i j different
    rw [newLift i, newLift j, equal]
  have wrapDifferent : lift j + steps j ≠ lift i + width + steps i := by
    intro equal
    apply disjoint j i (Ne.symm different)
    calc
      after j = (lift j + steps j) % width := newLift j
      _ = (lift i + width + steps i) % width := congrArg (fun x => x % width) equal
      _ = (lift i + steps i) % width := by rw [Int.add_right_comm, Int.add_emod_right]
      _ = after i := (newLift i).symm
  refine ⟨preserves_adjacent_lift _ _ _ _ inOrder (unit i) (unit j) liftDifferent, ?_⟩
  have wrap := preserves_adjacent_lift _ _ _ _ withinRing (unit j) (unit i) wrapDifferent
  rwa [Int.add_right_comm] at wrap

theorem preserves_ring_schedule {count : Nat} (width : Int) (length : Nat)
    (positions steps : Nat → Fin count → Int)
    (initial : RingOrder width (positions 0))
    (moves : ∀ t, t < length → ∀ i, positions (t + 1) i = (positions t i + steps t i) % width)
    (disjoint : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (unit : ∀ t, t < length → ∀ i, UnitStep (steps t i)) :
    RingOrder width (positions length) := by
  induction length with
  | zero => exact initial
  | succ t previous =>
    have withinSchedule {s : Nat} (inPrefix : s < t) : s < t + 1 :=
      Nat.lt_trans inPrefix (Nat.lt_succ_self t)
    have atLast : t < t + 1 := Nat.lt_succ_self t
    exact preserves_ring_step
      (previous (fun s h => moves s (withinSchedule h)) (fun s h => disjoint s (withinSchedule h))
        (fun s h => unit s (withinSchedule h)))
      (moves t atLast) (disjoint t atLast) (unit t atLast)

theorem requires_ring_deviation {count : Nat} (width : Int) (length : Nat)
    (positions : Nat → Fin count → Int)
    (initial : RingOrder width (positions 0))
    (disjoint : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (changed : ¬ RingOrder width (positions length)) :
    ∃ t, t < length ∧ ∃ i,
      positions (t + 1) i ≠ positions t i % width ∧
      positions (t + 1) i ≠ (positions t i + 1) % width := by
  apply Classical.byContradiction
  intro noDeviation
  let steps (t : Nat) (i : Fin count) : Int :=
    if positions (t + 1) i = positions t i % width then 0 else 1
  apply changed
  refine preserves_ring_schedule width length positions steps initial ?_ disjoint ?_
  · intro t inRange i
    by_cases stay : positions (t + 1) i = positions t i % width
    · simp [steps, stay]
    · have advance : positions (t + 1) i = (positions t i + 1) % width :=
        Classical.byContradiction fun notAdvance => noDeviation ⟨t, inRange, i, stay, notAdvance⟩
      simpa [steps, stay] using advance
  · intro t _ i
    by_cases stay : positions (t + 1) i = positions t i % width <;> simp [steps, stay, UnitStep]

-- The full sum pays every floor and can carry the surplus of any one entry.
private theorem summed_floor {n : Nat} (paid base : Fin n → Int)
    (covered : ∀ i, base i ≤ paid i) :
    (List.ofFn base).sum ≤ (List.ofFn paid).sum ∧
      ∀ i, (List.ofFn base).sum + (paid i - base i) ≤ (List.ofFn paid).sum := by
  induction n with
  | zero => exact ⟨by simp, fun i => Fin.elim0 i⟩
  | succ n previous =>
    obtain ⟨tailFloor, tailExtra⟩ := previous (fun i => paid i.succ)
      (fun i => base i.succ) (fun i => covered i.succ)
    have headFloor := covered 0
    simp only [List.ofFn_succ, List.sum_cons]
    refine ⟨by omega, ?_⟩
    intro i
    refine Fin.cases ?_ (fun j => ?_) i
    · omega
    · have extra := tailExtra j
      omega

private theorem sum_constant (count : Nat) (value : Int) :
    (List.ofFn (fun (_ : Fin count) => value)).sum = (count : Int) * value := by
  induction count with
  | zero => simp
  | succ n previous => simp [List.ofFn_succ, previous, Int.add_mul, Int.add_comm]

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
  obtain ⟨t, inRange, i, notStay, notAdvance⟩ :=
    requires_ring_deviation width length positions initial disjoint changed
  let step : Fin length := ⟨t, inRange⟩
  have rows (s : Fin length) :=
    summed_floor (cost s) (fun _ => floor s) (coversFloor s)
  have floors (s : Fin length) : (count : Int) * floor s ≤ (List.ofFn (cost s)).sum := by
    simpa only [sum_constant] using (rows s).1
  have rowExtra := (rows step).2 i
  rw [sum_constant] at rowExtra
  have deviation := coversDeviation step i notStay notAdvance
  have scheduleExtra := (summed_floor (fun s => (List.ofFn (cost s)).sum)
    (fun s => (count : Int) * floor s) floors).2 step
  unfold ringCostFloor ringScheduleCost
  omega
