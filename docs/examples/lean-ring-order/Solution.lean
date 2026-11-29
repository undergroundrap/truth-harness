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

def forwardOffset (width anchor position : Int) : Int :=
  (position - anchor + width) % width

def SortedRingLabels {count : Nat} (width : Int) (positions : Fin (count + 1) → Int)
    (order : Fin (count + 1) → Fin (count + 1)) : Prop :=
  order 0 = 0 ∧ (∀ label, ∃ i, order i = label) ∧
    ∀ i j, i.val < j.val →
      forwardOffset width (positions 0) (positions (order i)) <
        forwardOffset width (positions 0) (positions (order j))

private theorem ring_order_iff_offsets {count : Nat} (width : Int)
    (positions : Fin (count + 1) → Int)
    (positive : 0 < width)
    (canonical : ∀ i, 0 ≤ positions i ∧ positions i < width) :
    RingOrder width positions ↔ ∀ i j, i.val < j.val →
      forwardOffset width (positions 0) (positions i) <
        forwardOffset width (positions 0) (positions j) := by
  constructor
  · rintro ⟨_, lift, residues, order⟩
    have offset (i) : forwardOffset width (positions 0) (positions i) = lift i - lift 0 := by
      have range : 0 ≤ lift i - lift 0 ∧ lift i - lift 0 < width := by
        by_cases first : i = 0
        · subst i
          omega
        · have afterFirst : (0 : Fin (count + 1)).val < i.val := by
            have nonzero : i.val ≠ 0 := fun zero => first (Fin.ext zero)
            exact Nat.pos_of_ne_zero nonzero
          have bounds := order 0 i afterFirst
          omega
      unfold forwardOffset
      rw [Int.add_emod_right, residues i, residues 0, ← Int.sub_emod, Int.emod_eq_of_lt range.1 range.2]
    intro i j before
    have bounds := order i j before
    rw [offset i, offset j]
    omega
  · intro increasing
    let lift (i) := positions 0 + forwardOffset width (positions 0) (positions i)
    have residues (i) : positions i = lift i % width := by
      have recombine : positions 0 + (positions i - positions 0) = positions i := by omega
      dsimp [lift, forwardOffset]
      rw [Int.add_emod_right, Int.add_emod, Int.emod_emod, ← Int.add_emod, recombine,
        Int.emod_eq_of_lt (canonical i).1 (canonical i).2]
    have range (i) : 0 ≤ forwardOffset width (positions 0) (positions i) ∧
        forwardOffset width (positions 0) (positions i) < width :=
      ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ positive⟩
    refine ⟨positive, lift, residues, ?_⟩
    intro i j before
    have rises := increasing i j before
    have leftRange := range i
    have rightRange := range j
    dsimp [lift]
    omega

-- The first rank at which two sorted labelings disagree would force both key orders.
private theorem sorted_labels_unique {n : Nat} (key : Fin n → Int)
    (first second : Fin n → Fin n)
    (firstCovers : ∀ label, ∃ i, first i = label)
    (secondCovers : ∀ label, ∃ i, second i = label)
    (firstSorted : ∀ i j, i.val < j.val → key (first i) < key (first j))
    (secondSorted : ∀ i j, i.val < j.val → key (second i) < key (second j)) :
    first = second := by
  have atRank (r : Nat) : ∀ i : Fin n, i.val = r → first i = second i := by
    induction r using Nat.strongRecOn
    rename_i r previous
    intro i rank
    by_cases same : first i = second i
    · exact same
    · obtain ⟨j, atJ⟩ := secondCovers (first i)
      obtain ⟨k, atK⟩ := firstCovers (second i)
      have afterJ : i.val < j.val := by
        rcases Nat.lt_trichotomy j.val i.val with earlier | equal | later
        · have agreement := previous j.val (by omega) j rfl
          have bad := firstSorted j i earlier
          rw [agreement, atJ] at bad
          omega
        · have atI := Fin.ext equal
          subst j
          exact False.elim (same atJ.symm)
        · exact later
      have afterK : i.val < k.val := by
        rcases Nat.lt_trichotomy k.val i.val with earlier | equal | later
        · have agreement := previous k.val (by omega) k rfl
          have bad := secondSorted k i earlier
          rw [← agreement, atK] at bad
          omega
        · have atI := Fin.ext equal
          subst k
          exact False.elim (same atK)
        · exact later
      have riseFirst := firstSorted i k afterK
      have riseSecond := secondSorted i j afterJ
      rw [atK] at riseFirst
      rw [atJ] at riseSecond
      omega
  funext i
  exact atRank i.val i rfl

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
  obtain ⟨sourceAnchor, sourceCovers, sourceIncreasing⟩ := sourceSorted
  obtain ⟨_, targetCovers, targetIncreasing⟩ := targetSorted
  have sourceCriterion := ring_order_iff_offsets width (fun i => sources (sourceOrder i))
    positive (fun i => sourceRange (sourceOrder i))
  have targetCriterion := ring_order_iff_offsets width (fun i => targets (sourceOrder i))
    positive (fun i => targetRange (sourceOrder i))
  constructor
  · apply sourceCriterion.mpr
    intro i j prior
    simpa only [sourceAnchor] using sourceIncreasing i j prior
  · intro ordered
    have sourceOnTarget (i j) (prior : i.val < j.val) :
        forwardOffset width (targets 0) (targets (sourceOrder i)) <
          forwardOffset width (targets 0) (targets (sourceOrder j)) := by
      simpa only [sourceAnchor] using targetCriterion.mp ordered i j prior
    exact different (sorted_labels_unique (fun label => forwardOffset width (targets 0) (targets label))
      sourceOrder targetOrder sourceCovers targetCovers sourceOnTarget targetIncreasing)

structure RingArc (width : Nat) where
  origin : Fin width
  destination : Fin width
  cost : Int

structure RingPathFamily {width length routes : Nat}
    (graph : Fin length → List (RingArc width)) where
  positions : Nat → Fin routes → Fin width
  move : Fin length → Fin routes → RingArc width
  disjoint : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j
  legal : ∀ t i, move t i ∈ graph t ∧
    (move t i).origin = positions t.val i ∧ (move t i).destination = positions (t.val + 1) i

def ringTransitionFloor {width : Nat} (arcs : List (RingArc width)) : Option Int :=
  (arcs.map RingArc.cost).min?

def ringArcSurplus {width : Nat} (floor : Int) (arc : RingArc width) : Option Int :=
  let origin : Int := arc.origin.val
  let destination : Int := arc.destination.val
  if destination ≠ origin % (width : Int) ∧ destination ≠ (origin + 1) % (width : Int)
  then some (arc.cost - floor) else none

def ringDeviationSurcharge {width length : Nat} (graph : Fin length → List (RingArc width))
    (floor : Fin length → Int) : Option Int :=
  (List.ofFn fun t => (graph t).filterMap (ringArcSurplus (floor t))).flatten.min?

def ringPaidCost {width length routes : Nat} {graph : Fin length → List (RingArc width)}
    (paths : RingPathFamily (routes := routes) graph) : Int :=
  ringScheduleCost (fun t i => (paths.move t i).cost)

private theorem sorted_ring_labels_injective {count : Nat} {width : Int}
    {positions : Fin (count + 1) → Int} {order : Fin (count + 1) → Fin (count + 1)}
    (sorted : SortedRingLabels width positions order) : Function.Injective order := by
  intro i j equal
  apply Fin.ext
  rcases Nat.lt_trichotomy i.val j.val with earlier | same | later
  · have rise := sorted.2.2 i j earlier
    rw [equal] at rise
    omega
  · exact same
  · have rise := sorted.2.2 j i later
    rw [equal] at rise
    omega

private theorem relabel_preserves_sum {n : Nat} (order : Fin n → Fin n)
    (injective : Function.Injective order) (covers : ∀ label, ∃ i, order i = label)
    (value : Fin n → Int) :
    (List.ofFn fun i => value (order i)).sum = (List.ofFn value).sum := by
  have nodup (f : Fin n → Fin n) (oneToOne : Function.Injective f) : (List.ofFn f).Nodup := by
    rw [List.nodup_iff_eq_of_getElem_eq]
    intro i j _ _ equal
    simp only [List.getElem_ofFn] at equal
    exact congrArg Fin.val (oneToOne equal)
  have labels : (List.ofFn order).Perm (List.ofFn (id : Fin n → Fin n)) := by
    apply (List.perm_ext_iff_of_nodup (nodup order injective) (nodup id (fun {_ _} h => h))).mpr
    intro label
    exact ⟨fun _ => List.mem_ofFn.mpr ⟨label, rfl⟩, fun _ => List.mem_ofFn.mpr (covers label)⟩
  have values := labels.map value
  simp only [List.map_ofFn, Function.comp_def, id] at values
  simp only [List.sum_eq_foldr]
  exact values.foldr_eq' (fun x _ y _ z => Int.add_left_comm y x z) 0

theorem ring_graph_cost_lower_bound {width length count : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := count + 1) graph)
    (sourceOrder targetOrder : Fin (count + 1) → Fin (count + 1))
    (positive : 0 < width)
    (sourceSorted : SortedRingLabels width (fun i => (paths.positions 0 i).val) sourceOrder)
    (targetSorted : SortedRingLabels width (fun i => (paths.positions length i).val) targetOrder)
    (different : sourceOrder ≠ targetOrder)
    (floor : Fin length → Int) (surcharge : Int)
    (floorsComputed : ∀ t, ringTransitionFloor (graph t) = some (floor t))
    (surchargeComputed : ringDeviationSurcharge graph floor = some surcharge) :
    ringCostFloor (count + 1) floor + surcharge ≤ ringPaidCost paths := by
  let positions (t : Nat) (i : Fin (count + 1)) : Int := (paths.positions t i).val
  have canonical (t i) : 0 ≤ positions t i ∧ positions t i < (width : Int) := by
    have inRange := (paths.positions t i).isLt
    dsimp [positions]
    omega
  obtain ⟨initial, changed⟩ := relabeled_ring_endpoint_change width (positions 0) (positions length)
    sourceOrder targetOrder (by omega) (canonical 0) (canonical length) sourceSorted targetSorted different
  have uniqueLabels := sorted_ring_labels_injective sourceSorted
  let paid (t : Fin length) (i : Fin (count + 1)) : Int := (paths.move t (sourceOrder i)).cost
  have disjoint (t) (within : t < length) (i j) (differentLabels : i ≠ j) :
      positions (t + 1) (sourceOrder i) ≠ positions (t + 1) (sourceOrder j) := by
    intro samePosition
    apply paths.disjoint t within (sourceOrder i) (sourceOrder j)
      (fun equal => differentLabels (uniqueLabels equal))
    apply Fin.ext
    exact Int.ofNat_inj.mp samePosition
  have coversFloor (t i) : floor t ≤ paid t i := by
    have scan : ((graph t).map RingArc.cost).min? = some (floor t) := floorsComputed t
    exact (List.min?_eq_some_iff.mp scan).2 _ (List.mem_map_of_mem (paths.legal t (sourceOrder i)).1)
  have coversDeviation (t : Fin length) (i : Fin (count + 1))
      (notStay : positions (t.val + 1) (sourceOrder i) ≠ positions t.val (sourceOrder i) % width)
      (notAdvance : positions (t.val + 1) (sourceOrder i) ≠ (positions t.val (sourceOrder i) + 1) % width) :
      floor t + surcharge ≤ paid t i := by
    let arc := paths.move t (sourceOrder i)
    have legal := paths.legal t (sourceOrder i)
    have listed : arc.cost - floor t ∈ (graph t).filterMap (ringArcSurplus (floor t)) := by
      apply List.mem_filterMap.mpr
      refine ⟨arc, legal.1, ?_⟩
      have away : (arc.destination.val : Int) ≠ (arc.origin.val : Int) % width ∧
          (arc.destination.val : Int) ≠ ((arc.origin.val : Int) + 1) % width := by
        change ((paths.move t (sourceOrder i)).destination.val : Int) ≠
          ((paths.move t (sourceOrder i)).origin.val : Int) % width ∧
          ((paths.move t (sourceOrder i)).destination.val : Int) ≠
            (((paths.move t (sourceOrder i)).origin.val : Int) + 1) % width
        rw [legal.2.1, legal.2.2]
        exact ⟨notStay, notAdvance⟩
      simp [ringArcSurplus, away]
    let rows := List.ofFn fun s => (graph s).filterMap (ringArcSurplus (floor s))
    have all : arc.cost - floor t ∈ rows.flatten :=
      List.mem_flatten_of_mem (List.mem_ofFn.mpr ⟨t, rfl⟩) listed
    have scan : rows.flatten.min? = some surcharge := surchargeComputed
    have lower := (List.min?_eq_some_iff.mp scan).2 _ all
    change floor t + surcharge ≤ arc.cost
    omega
  have bound := ring_schedule_cost_lower_bound width (fun t i => positions t (sourceOrder i))
    paid floor surcharge initial disjoint changed coversFloor coversDeviation
  have sameCosts : ringScheduleCost paid = ringPaidCost paths := by
    have rows : (fun t => (List.ofFn (paid t)).sum) =
        (fun t => (List.ofFn fun i => (paths.move t i).cost).sum) :=
      funext fun t => relabel_preserves_sum sourceOrder uniqueLabels sourceSorted.2.1
        (fun i => (paths.move t i).cost)
    unfold ringPaidCost ringScheduleCost
    rw [rows]
  exact sameCosts ▸ bound
