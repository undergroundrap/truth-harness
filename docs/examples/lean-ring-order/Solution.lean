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

def ringMoveDeviates {count : Nat} (width : Int) (positions : Nat → Fin count → Int)
    (t : Nat) (i : Fin count) : Prop :=
  positions (t + 1) i ≠ positions t i % width ∧
    positions (t + 1) i ≠ (positions t i + 1) % width

theorem changed_projected_triple_has_deviation {count : Nat} (width : Int) (length : Nat)
    (positions : Nat → Fin count → Int) (labels : Fin 3 → Fin count)
    (sourceOrder targetOrder : Fin 3 → Fin 3)
    (positive : 0 < width)
    (sourceRange : ∀ i, 0 ≤ positions 0 i ∧ positions 0 i < width)
    (targetRange : ∀ i, 0 ≤ positions length i ∧ positions length i < width)
    (distinct : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (embeds : Function.Injective labels)
    (sourceSorted : SortedRingLabels width (fun i => positions 0 (labels i)) sourceOrder)
    (targetSorted : SortedRingLabels width (fun i => positions length (labels i)) targetOrder)
    (changed : sourceOrder ≠ targetOrder) :
    ∃ t, t < length ∧ ∃ i, ringMoveDeviates width positions t (labels i) := by
  let project (t : Nat) (i : Fin 3) := positions t (labels (sourceOrder i))
  obtain ⟨initial, final⟩ := relabeled_ring_endpoint_change width
    (fun i => positions 0 (labels i)) (fun i => positions length (labels i))
    sourceOrder targetOrder positive
    (fun i => sourceRange (labels i)) (fun i => targetRange (labels i))
    sourceSorted targetSorted changed
  have sorted := sorted_ring_labels_injective sourceSorted
  have disjoint (t) (within : t < length) (i j) (different : i ≠ j) :
      project (t + 1) i ≠ project (t + 1) j :=
    distinct t within _ _ (fun eq => different (sorted (embeds eq)))
  obtain ⟨t, within, i, notStay, notAdvance⟩ :=
    requires_ring_deviation width length project initial disjoint final
  exact ⟨t, within, sourceOrder i, notStay, notAdvance⟩

theorem changed_triples_force_two_deviators (width : Int) (length : Nat)
    (positions : Nat → Fin 4 → Int)
    (label : Fin 4 → Fin 3 → Fin 4)
    (sourceOrder targetOrder : Fin 4 → Fin 3 → Fin 3)
    (positive : 0 < width)
    (sourceRange : ∀ i, 0 ≤ positions 0 i ∧ positions 0 i < width)
    (targetRange : ∀ i, 0 ≤ positions length i ∧ positions length i < width)
    (distinct : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (embeds : ∀ omitted, Function.Injective (label omitted))
    (skips : ∀ omitted i, label omitted i ≠ omitted)
    (sourceSorted : ∀ omitted,
      SortedRingLabels width (fun i => positions 0 (label omitted i)) (sourceOrder omitted))
    (targetSorted : ∀ omitted,
      SortedRingLabels width (fun i => positions length (label omitted i)) (targetOrder omitted))
    (changed : ∀ omitted, sourceOrder omitted ≠ targetOrder omitted) :
    ∃ t, t < length ∧ ∃ s, s < length ∧ ∃ i j : Fin 4, i ≠ j ∧
      ringMoveDeviates width positions t i ∧ ringMoveDeviates width positions s j := by
  have forced (omitted : Fin 4) :
      ∃ t, t < length ∧ ∃ i, i ≠ omitted ∧ ringMoveDeviates width positions t i := by
    obtain ⟨t, within, i, deviates⟩ := changed_projected_triple_has_deviation width length positions
      (label omitted) (sourceOrder omitted) (targetOrder omitted) positive sourceRange targetRange
      distinct (embeds omitted) (sourceSorted omitted) (targetSorted omitted) (changed omitted)
    exact ⟨t, within, label omitted i, skips omitted i, deviates⟩
  obtain ⟨t, withinT, i, _, deviatesI⟩ := forced 0
  obtain ⟨s, withinS, j, different, deviatesJ⟩ := forced i
  exact ⟨t, withinT, s, withinS, i, j, Ne.symm different, deviatesI, deviatesJ⟩

private theorem sum_ofFn_add {n : Nat} (a b : Fin n → Int) :
    (List.ofFn fun i => a i + b i).sum = (List.ofFn a).sum + (List.ofFn b).sum := by
  induction n with
  | zero => simp
  | succ n previous =>
    simp only [List.ofFn_succ, List.sum_cons]
    rw [previous (fun i => a i.succ) (fun i => b i.succ)]
    omega

private theorem sum_at_one_rank {n : Nat} (rank : Fin n) (charge : Int) :
    (List.ofFn fun i => if i = rank then charge else 0).sum = charge := by
  induction n with
  | zero => exact Fin.elim0 rank
  | succ n previous =>
    refine Fin.cases ?_ (fun i => ?_) rank
    · have tail : (fun i : Fin n => if i.succ = (0 : Fin (n + 1)) then charge else 0) =
          (fun _ => (0 : Int)) := by
        funext i
        simp [Fin.succ_ne_zero]
      rw [List.ofFn_succ, List.sum_cons, tail, sum_constant]
      simp
    · simp [List.ofFn_succ, previous, Ne.symm (Fin.succ_ne_zero i)]

theorem ring_triple_cost_lower_bound {length : Nat} (width : Int)
    (positions : Nat → Fin 4 → Int) (cost : Fin length → Fin 4 → Int)
    (label : Fin 4 → Fin 3 → Fin 4)
    (sourceOrder targetOrder : Fin 4 → Fin 3 → Fin 3)
    (positive : 0 < width)
    (sourceRange : ∀ i, 0 ≤ positions 0 i ∧ positions 0 i < width)
    (targetRange : ∀ i, 0 ≤ positions length i ∧ positions length i < width)
    (distinct : ∀ t, t < length → ∀ i j, i ≠ j → positions (t + 1) i ≠ positions (t + 1) j)
    (embeds : ∀ omitted, Function.Injective (label omitted))
    (skips : ∀ omitted i, label omitted i ≠ omitted)
    (sourceSorted : ∀ omitted,
      SortedRingLabels width (fun i => positions 0 (label omitted i)) (sourceOrder omitted))
    (targetSorted : ∀ omitted,
      SortedRingLabels width (fun i => positions length (label omitted i)) (targetOrder omitted))
    (changed : ∀ omitted, sourceOrder omitted ≠ targetOrder omitted)
    (floor : Fin length → Int) (surcharge : Int)
    (coversFloor : ∀ t i, floor t ≤ cost t i)
    (coversDeviation : ∀ t i, ringMoveDeviates width positions t.val i → floor t + surcharge ≤ cost t i) :
    ringCostFloor 4 floor + 2 * surcharge ≤ ringScheduleCost cost := by
  obtain ⟨t, withinT, s, withinS, i, j, different, provesI, provesJ⟩ :=
    changed_triples_force_two_deviators width length positions label sourceOrder targetOrder positive
      sourceRange targetRange distinct embeds skips sourceSorted targetSorted changed
  let firstTime : Fin length := ⟨t, withinT⟩
  let secondTime : Fin length := ⟨s, withinS⟩
  let first (time : Fin length) (k : Fin 4) :=
    if time = firstTime ∧ k = i then surcharge else 0
  let second (time : Fin length) (k : Fin 4) :=
    if time = secondTime ∧ k = j then surcharge else 0
  let adjusted (time : Fin length) (k : Fin 4) := floor time + first time k + second time k
  have covered (time : Fin length) (k : Fin 4) : adjusted time k ≤ cost time k := by
    by_cases atFirst : time = firstTime ∧ k = i
    · rw [atFirst.1, atFirst.2]
      simpa [adjusted, first, second, different] using coversDeviation firstTime i provesI
    · by_cases atSecond : time = secondTime ∧ k = j
      · rw [atSecond.1, atSecond.2]
        simpa [adjusted, first, second, Ne.symm different] using coversDeviation secondTime j provesJ
      · simpa only [adjusted, first, second, atFirst, atSecond, ite_false, Int.add_zero]
          using coversFloor time k
  have rows (time : Fin length) : (List.ofFn (adjusted time)).sum ≤ (List.ofFn (cost time)).sum :=
    (summed_floor (cost time) (adjusted time) (covered time)).1
  have total : ringScheduleCost adjusted ≤ ringScheduleCost cost :=
    (summed_floor (fun time => (List.ofFn (cost time)).sum)
      (fun time => (List.ofFn (adjusted time)).sum) rows).1
  have chargePerRow (time chosen : Fin length) (k : Fin 4) :
      (List.ofFn fun l : Fin 4 => if time = chosen ∧ l = k then surcharge else 0).sum =
        (if time = chosen then surcharge else 0) := by
    by_cases atChosen : time = chosen
    · simpa [atChosen] using sum_at_one_rank k surcharge
    · simp [atChosen]
  have computedRow : (fun time => (List.ofFn (adjusted time)).sum) = fun time =>
      ((4 : Nat) : Int) * floor time + (if time = firstTime then surcharge else 0) +
        (if time = secondTime then surcharge else 0) := by
    funext time
    simp only [adjusted, first, second, sum_ofFn_add, sum_constant, chargePerRow]
  calc
    ringCostFloor 4 floor + 2 * surcharge = ringScheduleCost adjusted := by
      unfold ringCostFloor ringScheduleCost
      rw [computedRow, sum_ofFn_add, sum_ofFn_add, sum_at_one_rank, sum_at_one_rank]
      omega
    _ ≤ ringScheduleCost cost := total

def ringArcLayer {width length : Nat} (graph : Fin length → List (RingArc width))
    (layer : Nat) : List (RingArc width) :=
  if inside : layer < length then graph ⟨layer, inside⟩ else []

def ringForwardReach {width length : Nat} (graph : Fin length → List (RingArc width))
    (source : Fin width) : Nat → Fin width → Bool
  | 0, destination => decide (destination = source)
  | layer + 1, destination => (ringArcLayer graph layer).any fun arc =>
    decide (arc.destination = destination) && ringForwardReach graph source layer arc.origin

def ringBackwardReach {width length : Nat} (graph : Fin length → List (RingArc width))
    (target : Fin width) : Nat → Nat → Fin width → Bool
  | 0, _, origin => decide (origin = target)
  | remaining + 1, layer, origin => (ringArcLayer graph layer).any fun arc =>
    decide (arc.origin = origin) && ringBackwardReach graph target remaining (layer + 1) arc.destination

theorem ring_paid_arc_passes_reachability {width length routes : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := routes) graph)
    (t : Fin length) (label : Fin routes) :
    ringForwardReach graph (paths.positions 0 label) t.val (paths.move t label).origin = true ∧
      ringBackwardReach graph (paths.positions length label) (length - (t.val + 1))
        (t.val + 1) (paths.move t label).destination = true := by
  have forward (layer : Nat) (inside : layer ≤ length) :
      ringForwardReach graph (paths.positions 0 label) layer (paths.positions layer label) = true := by
    induction layer with
    | zero => simp [ringForwardReach]
    | succ layer previous =>
      have beforeEnd : layer < length := by omega
      let step : Fin length := ⟨layer, beforeEnd⟩
      obtain ⟨listed, origin, destination⟩ := paths.legal step label
      rw [ringForwardReach]
      apply List.any_eq_true.mpr
      refine ⟨paths.move step label, ?_, ?_⟩
      · simpa [ringArcLayer, beforeEnd, step] using listed
      · simp [origin, destination, step, previous (by omega)]
  have backward (remaining : Nat) (layer : Nat) (ends : layer + remaining = length) :
      ringBackwardReach graph (paths.positions length label) remaining layer
        (paths.positions layer label) = true := by
    induction remaining generalizing layer with
    | zero =>
      have atEnd : layer = length := by omega
      simp [ringBackwardReach, atEnd]
    | succ remaining later =>
      have beforeEnd : layer < length := by omega
      let step : Fin length := ⟨layer, beforeEnd⟩
      obtain ⟨listed, origin, destination⟩ := paths.legal step label
      rw [ringBackwardReach]
      apply List.any_eq_true.mpr
      refine ⟨paths.move step label, ?_, ?_⟩
      · simpa [ringArcLayer, beforeEnd, step] using listed
      · simp [origin, destination, step, later (layer + 1) (by omega)]
  have used := paths.legal t label
  have within := t.isLt
  constructor
  · rw [used.2.1]
    exact forward t.val (by omega)
  · rw [used.2.2]
    exact backward (length - (t.val + 1)) (t.val + 1) (by omega)

private theorem forward_offset_translate (width anchor origin destination : Int) :
    forwardOffset width (forwardOffset width anchor origin) (forwardOffset width anchor destination) =
      forwardOffset width origin destination := by
  unfold forwardOffset
  simp only [Int.add_emod_right]
  rw [← Int.sub_emod]
  congr 1
  omega

private theorem forward_offset_piecewise (width origin destination : Int)
    (hOrigin : 0 ≤ origin ∧ origin < width) (hDest : 0 ≤ destination ∧ destination < width) :
    forwardOffset width origin destination =
      if origin ≤ destination then destination - origin else destination - origin + width := by
  unfold forwardOffset
  by_cases h : origin ≤ destination
  · simp only [h, ite_true, Int.add_emod_right]
    exact Int.emod_eq_of_lt (by omega) (by omega)
  · simp only [h, ite_false]
    exact Int.emod_eq_of_lt (by omega) (by omega)

private theorem forward_offset_comparison (width anchor left right : Int)
    (hAnchor : 0 ≤ anchor ∧ anchor < width)
    (hLeft : 0 ≤ left ∧ left < width) (hRight : 0 ≤ right ∧ right < width) :
    forwardOffset width anchor left < forwardOffset width anchor right ↔
      (right < anchor ∧ anchor ≤ left) ∨ ((anchor ≤ left ↔ anchor ≤ right) ∧ left < right) := by
  rw [forward_offset_piecewise width anchor left hAnchor hLeft,
    forward_offset_piecewise width anchor right hAnchor hRight]
  by_cases leftAfter : anchor ≤ left <;> by_cases rightAfter : anchor ≤ right <;>
    simp [leftAfter, rightAfter] <;> omega

theorem triple_agreement_iff_anchored {count : Nat} (width : Int)
    (sources targets : Fin count → Int) (keep : Fin count → Prop)
    (anchor : Fin count) (kept : keep anchor) (positive : 0 < width) :
    (∀ a b c, keep a → keep b → keep c →
      (forwardOffset width (sources a) (sources b) < forwardOffset width (sources a) (sources c) ↔
       forwardOffset width (targets a) (targets b) < forwardOffset width (targets a) (targets c))) ↔
    (∀ b c, keep b → keep c →
      (forwardOffset width (sources anchor) (sources b) < forwardOffset width (sources anchor) (sources c) ↔
       forwardOffset width (targets anchor) (targets b) < forwardOffset width (targets anchor) (targets c))) := by
  constructor
  · intro all b c hb hc
    exact all anchor b c kept hb hc
  · intro anchored a b c ha hb hc
    let s (i : Fin count) := forwardOffset width (sources anchor) (sources i)
    let t (i : Fin count) := forwardOffset width (targets anchor) (targets i)
    have sRange (i) : 0 ≤ s i ∧ s i < width :=
      ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ positive⟩
    have tRange (i) : 0 ≤ t i ∧ t i < width :=
      ⟨Int.emod_nonneg _ (by omega), Int.emod_lt_of_pos _ positive⟩
    have ltAB : s a < s b ↔ t a < t b := anchored a b ha hb
    have ltAC : s a < s c ↔ t a < t c := anchored a c ha hc
    have ltBC : s b < s c ↔ t b < t c := anchored b c hb hc
    have ltBA : s b < s a ↔ t b < t a := anchored b a hb ha
    have ltCA : s c < s a ↔ t c < t a := anchored c a hc ha
    have comparison :
        (forwardOffset width (s a) (s b) < forwardOffset width (s a) (s c)) ↔
        (forwardOffset width (t a) (t b) < forwardOffset width (t a) (t c)) := by
      rw [forward_offset_comparison width (s a) (s b) (s c) (sRange a) (sRange b) (sRange c),
        forward_offset_comparison width (t a) (t b) (t c) (tRange a) (tRange b) (tRange c)]
      omega
    simpa only [s, t, forward_offset_translate] using comparison

def ringArcDeviates {width : Nat} (arc : RingArc width) : Bool :=
  (ringArcSurplus 0 arc).isSome

def ringRouteCandidates {width : Nat} (arcs : List (RingArc width))
    (previous : Fin width → Bool → Option Int) (destination : Fin width) (deviated : Bool) : List Int :=
  [false, true].flatMap fun before =>
    arcs.filterMap fun arc =>
      if arc.destination = destination ∧ (before || ringArcDeviates arc) = deviated
      then (previous arc.origin before).map (· + arc.cost)
      else none

def ringRouteMin {width length : Nat} (graph : Fin length → List (RingArc width))
    (source : Fin width) : Nat → Fin width → Bool → Option Int
  | 0, destination, deviated => if destination = source ∧ deviated = false then some 0 else none
  | layer + 1, destination, deviated =>
    (ringRouteCandidates (ringArcLayer graph layer) (ringRouteMin graph source layer) destination deviated).min?

def ringPaidPrefix {width length routes : Nat} {graph : Fin length → List (RingArc width)}
    (paths : RingPathFamily (routes := routes) graph) (label : Fin routes) : Nat → Int × Bool
  | 0 => (0, false)
  | layer + 1 =>
    let prior := ringPaidPrefix paths label layer
    if inside : layer < length then
      let arc := paths.move ⟨layer, inside⟩ label
      (prior.1 + arc.cost, prior.2 || ringArcDeviates arc)
    else prior

theorem ring_route_category_lower_bound {width length routes : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := routes) graph)
    (label : Fin routes) (layer : Nat) (inside : layer ≤ length) :
    ∃ lower, ringRouteMin graph (paths.positions 0 label) layer (paths.positions layer label)
      (ringPaidPrefix paths label layer).2 = some lower ∧ lower ≤ (ringPaidPrefix paths label layer).1 := by
  induction layer with
  | zero =>
    exact ⟨0, by simp [ringRouteMin, ringPaidPrefix], by simp [ringPaidPrefix]⟩
  | succ layer previous =>
    have beforeEnd : layer < length := by omega
    let step : Fin length := ⟨layer, beforeEnd⟩
    let arc := paths.move step label
    let prior := ringPaidPrefix paths label layer
    let source := paths.positions 0 label
    let destination := paths.positions (layer + 1) label
    obtain ⟨lower, calculated, below⟩ := previous (by omega)
    have listed := (paths.legal step label).1
    have origin := (paths.legal step label).2.1
    have arrives := (paths.legal step label).2.2
    have newPrefix : ringPaidPrefix paths label (layer + 1) =
        (prior.1 + arc.cost, prior.2 || ringArcDeviates arc) := by
      simp [ringPaidPrefix, beforeEnd, prior, arc, step]
    rw [newPrefix, ringRouteMin]
    let candidates := ringRouteCandidates (ringArcLayer graph layer) (ringRouteMin graph source layer)
      destination (prior.2 || ringArcDeviates arc)
    have candidate : lower + arc.cost ∈ candidates := by
      dsimp [candidates, ringRouteCandidates]
      apply List.mem_flatMap.mpr
      refine ⟨prior.2, ?_, ?_⟩
      · cases prior.2 <;> simp
      · apply List.mem_filterMap.mpr
        refine ⟨arc, ?_, ?_⟩
        · simpa [ringArcLayer, beforeEnd, arc, step] using listed
        · change (paths.move step label).origin = paths.positions layer label at origin
          change (paths.move step label).destination = destination at arrives
          have through : ringRouteMin graph source layer arc.origin prior.2 = some lower := by
            change ringRouteMin graph source layer (paths.move step label).origin prior.2 = some lower
            rw [origin]
            exact calculated
          have valid : arc.destination = destination := arrives
          simp [valid, through]
    change ∃ bound, candidates.min? = some bound ∧ bound ≤ prior.1 + arc.cost
    cases scanned : candidates.min? with
    | none =>
      have empty := List.min?_eq_none_iff.mp scanned
      simp [empty] at candidate
    | some bound =>
      have atMost := (List.min?_eq_some_iff.mp scanned).2 _ candidate
      exact ⟨bound, rfl, Int.le_trans atMost (Int.add_le_add_right below arc.cost)⟩

private theorem indexed_vertices_nodup {n m : Nat} (f : Fin n → Fin m)
    (injective : Function.Injective f) : (List.ofFn f).Nodup := by
  rw [List.nodup_iff_eq_of_getElem_eq]
  intro i j _ _ equal
  simp only [List.getElem_ofFn] at equal
  exact congrArg Fin.val (injective equal)

private theorem sum_filtered_prices_le {α : Type} (price : α → Int) (nonnegative : ∀ v, 0 ≤ price v)
    (present : α → Bool) (vertices : List α) :
    ((vertices.filter present).map price).sum ≤ (vertices.map price).sum := by
  induction vertices with
  | nil => simp
  | cons head tail previous =>
    have headPrice := nonnegative head
    cases choose : present head <;> simp [choose] <;> omega

private theorem sum_arrival_prices_le {width routes : Nat} (arrival : Fin routes → Fin width)
    (distinct : Function.Injective arrival) (price : Fin width → Int)
    (nonnegative : ∀ v, 0 ≤ price v) :
    (List.ofFn fun i => price (arrival i)).sum ≤ (List.ofFn price).sum := by
  let picked := List.ofFn arrival
  let all := List.ofFn (id : Fin width → Fin width)
  let present (v : Fin width) : Bool := decide (v ∈ picked)
  have unique : all.Nodup := indexed_vertices_nodup id (fun {_ _} equal => equal)
  have filtered : (all.filter present).Nodup := unique.sublist List.filter_sublist
  have same : picked.Perm (all.filter present) := by
    apply (List.perm_ext_iff_of_nodup (indexed_vertices_nodup arrival distinct) filtered).mpr
    intro vertex
    constructor
    · intro selected
      exact List.mem_filter.mpr ⟨List.mem_ofFn.mpr ⟨vertex, rfl⟩, decide_eq_true_eq.mpr selected⟩
    · intro selected
      simpa only [present, decide_eq_true_eq] using (List.mem_filter.mp selected).2
  have pricesEqual := (same.map price).foldr_eq' (fun x _ y _ z => Int.add_left_comm y x z) 0
  have filteredPrices := sum_filtered_prices_le price nonnegative present all
  change (picked.map price).sum = ((all.filter present).map price).sum at pricesEqual
  have mapsLe : (picked.map price).sum ≤ (all.map price).sum := pricesEqual ▸ filteredPrices
  simpa only [picked, all, List.map_ofFn, Function.comp_def, id] using mapsLe

theorem ring_vertex_price_discount_lower_bound {width length routes : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := routes) graph)
    (price : Fin length → Fin width → Int) (lower : Int)
    (nonnegative : ∀ t v, 0 ≤ price t v)
    (pricedLower : lower ≤ ringScheduleCost
      (fun t i => (paths.move t i).cost + price t (paths.move t i).destination)) :
    lower - ringScheduleCost price ≤ ringPaidCost paths := by
  let costs (t : Fin length) (i : Fin routes) := (paths.move t i).cost
  let fees (t : Fin length) (i : Fin routes) := price t (paths.move t i).destination
  have distinct (t : Fin length) : Function.Injective (fun i => (paths.move t i).destination) := by
    intro i j equal
    apply Classical.byContradiction
    intro different
    exact paths.disjoint t.val t.isLt i j different
      ((paths.legal t i).2.2.symm.trans (equal.trans (paths.legal t j).2.2))
  have rowFees (t : Fin length) : (List.ofFn (fees t)).sum ≤ (List.ofFn (price t)).sum :=
    sum_arrival_prices_le (fun i => (paths.move t i).destination) (distinct t) (price t) (nonnegative t)
  have totalFees : ringScheduleCost fees ≤ ringScheduleCost price :=
    (summed_floor (fun t => (List.ofFn (price t)).sum) (fun t => (List.ofFn (fees t)).sum) rowFees).1
  have rows : (fun t => (List.ofFn fun i => costs t i + fees t i).sum) =
      (fun t => (List.ofFn (costs t)).sum + (List.ofFn (fees t)).sum) :=
    funext fun t => sum_ofFn_add (costs t) (fees t)
  have priced : ringScheduleCost (fun t i => costs t i + fees t i) =
      ringPaidCost paths + ringScheduleCost fees := by
    unfold ringPaidCost ringScheduleCost
    rw [rows, sum_ofFn_add]
  have paid : lower ≤ ringPaidCost paths + ringScheduleCost fees := priced ▸ pricedLower
  omega

private theorem sum_fin_mul_left {n : Nat} (value : Int) (f : Fin n → Int) :
    (List.ofFn fun i => value * f i).sum = value * (List.ofFn f).sum := by
  induction n with
  | zero => simp
  | succ n previous => simp [List.ofFn_succ, previous, Int.mul_add]

private theorem sum_fin_mul_right {n : Nat} (f : Fin n → Int) (value : Int) :
    (List.ofFn fun i => f i * value).sum = (List.ofFn f).sum * value := by
  calc
    _ = (List.ofFn fun i => value * f i).sum :=
      congrArg (fun g : Fin n → Int => (List.ofFn g).sum) (funext fun i => Int.mul_comm _ _)
    _ = _ := (sum_fin_mul_left value f).trans (Int.mul_comm _ _)

private theorem sum_fin_matrix_swap {n m : Nat} (f : Fin n → Fin m → Int) :
    (List.ofFn fun i => (List.ofFn (f i)).sum).sum =
      (List.ofFn fun j => (List.ofFn fun i => f i j).sum).sum := by
  induction n with
  | zero => simp [List.ofFn_zero, sum_constant]
  | succ n previous =>
    rw [List.ofFn_succ, List.sum_cons, previous (fun i => f i.succ)]
    simp only [List.ofFn_succ, List.sum_cons]
    exact (sum_ofFn_add (f 0) (fun j => (List.ofFn fun i : Fin n => f i.succ j).sum)).symm

theorem ring_price_mixture_ceiling {families vertices : Nat}
    (weight cost : Fin families → Int) (price : Fin vertices → Int)
    (excess : Fin families → Fin vertices → Int) (lower : Int)
    (weightNonnegative : ∀ i, 0 ≤ weight i) (priceNonnegative : ∀ j, 0 ≤ price j)
    (averageCapacity : ∀ j, (List.ofFn fun i => weight i * excess i j).sum ≤ 0)
    (belowEachFamily : ∀ i, lower ≤ cost i + (List.ofFn fun j => price j * excess i j).sum) :
    (List.ofFn weight).sum * lower ≤ (List.ofFn fun i => weight i * cost i).sum := by
  let penalty (i : Fin families) := (List.ofFn fun j => price j * excess i j).sum
  let excessSum (j : Fin vertices) := (List.ofFn fun i => weight i * excess i j).sum
  have weighted (i : Fin families) : weight i * lower ≤ weight i * (cost i + penalty i) :=
    Int.mul_le_mul_of_nonneg_left (belowEachFamily i) (weightNonnegative i)
  have sumBound := (summed_floor (fun i => weight i * (cost i + penalty i))
    (fun i => weight i * lower) weighted).1
  have cap (j : Fin vertices) : price j * excessSum j ≤ 0 := by
    simpa using Int.mul_le_mul_of_nonneg_left (averageCapacity j) (priceNonnegative j)
  have nonpositive := (summed_floor (fun _ : Fin vertices => (0 : Int))
    (fun j => price j * excessSum j) cap).1
  rw [sum_constant, Int.mul_zero] at nonpositive
  have transpose : (List.ofFn fun i => weight i * penalty i).sum =
      (List.ofFn fun j => price j * excessSum j).sum := by
    calc
      _ = (List.ofFn fun i => (List.ofFn fun j => weight i * (price j * excess i j)).sum).sum :=
        congrArg (fun f : Fin families → Int => (List.ofFn f).sum)
          (funext fun i => (sum_fin_mul_left (weight i) _).symm)
      _ = (List.ofFn fun j => (List.ofFn fun i => weight i * (price j * excess i j)).sum).sum :=
        sum_fin_matrix_swap (fun i j => weight i * (price j * excess i j))
      _ = _ := by
        apply congrArg (fun f : Fin vertices → Int => (List.ofFn f).sum)
        funext j
        simp only [Int.mul_left_comm (weight _) (price j), sum_fin_mul_left, excessSum]
  simp only [Int.mul_add] at sumBound
  rw [sum_fin_mul_right, sum_ofFn_add, transpose] at sumBound
  omega

inductive RingVertexSplit (width routes : Nat) where
  | leaf (bound : Option Int)
  | split (layer : Nat) (vertex : Fin width) (label : Fin routes)
      (visit avoid : RingVertexSplit width routes)

def ringSplitMinimum (first second : Option Int) : Option Int :=
  match first, second with
  | none, _ => second
  | _, none => first
  | some a, some b => some (min a b)

def ringSplitLower {width routes : Nat} : RingVertexSplit width routes → Option Int
  | .leaf bound => bound
  | .split _ _ _ visit avoid => ringSplitMinimum (ringSplitLower visit) (ringSplitLower avoid)

def ringSplitSoundFor {width routes : Nat} (positions : Nat → Fin routes → Fin width) (cost : Int) :
    RingVertexSplit width routes → Prop
  | .leaf bound => ∃ lower, bound = some lower ∧ lower ≤ cost
  | .split layer vertex label visit avoid =>
    ((positions layer label = vertex ∧
        ∀ other, other ≠ label → positions layer other ≠ vertex) →
      ringSplitSoundFor positions cost visit) ∧
    (positions layer label ≠ vertex → ringSplitSoundFor positions cost avoid)

theorem ring_vertex_split_tree_lower_bound {width routes : Nat}
    (positions : Nat → Fin routes → Fin width) (cost : Int)
    (distinct : ∀ layer, Function.Injective (positions layer))
    (tree : RingVertexSplit width routes) (leaves : ringSplitSoundFor positions cost tree) :
    ∃ lower, ringSplitLower tree = some lower ∧ lower ≤ cost := by
  induction tree with
  | leaf bound => exact leaves
  | split layer vertex label visit avoid visitIH avoidIH =>
    by_cases uses : positions layer label = vertex
    · have reserved : ∀ other, other ≠ label → positions layer other ≠ vertex := by
        intro other different conflict
        exact different (distinct layer (conflict.trans uses.symm))
      obtain ⟨low, eq, le⟩ := visitIH (leaves.1 ⟨uses, reserved⟩)
      rw [ringSplitLower, eq]
      cases ringSplitLower avoid with
      | none => exact ⟨low, rfl, le⟩
      | some other => exact ⟨min low other, rfl, Int.le_trans (Int.min_le_left low other) le⟩
    · obtain ⟨low, eq, le⟩ := avoidIH (leaves.2 uses)
      rw [ringSplitLower, eq]
      cases ringSplitLower visit with
      | none => exact ⟨low, rfl, le⟩
      | some other => exact ⟨min other low, rfl, Int.le_trans (Int.min_le_right other low) le⟩

def ringPaidRows {width length routes : Nat} {graph : Fin length → List (RingArc width)}
    (paths : RingPathFamily (routes := routes) graph) : List Int :=
  List.ofFn fun t => (List.ofFn fun label => (paths.move t label).cost).sum

theorem ring_forced_separator_lower_bound {width length routes : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := routes) graph)
    (cut : Fin length) (interior : 0 < cut.val)
    (candidate : Fin routes → Fin width)
    (unique : ∀ label vertex,
      ringForwardReach graph (paths.positions 0 label) cut.val vertex = true →
      ringBackwardReach graph (paths.positions length label) (length - cut.val) cut.val vertex = true →
      vertex = candidate label)
    (prefixLower suffixLower : Int)
    (prefixSound : (∀ label, paths.positions cut.val label = candidate label) →
      prefixLower ≤ ((ringPaidRows paths).take cut.val).sum)
    (suffixSound : (∀ label, paths.positions cut.val label = candidate label) →
      suffixLower ≤ ((ringPaidRows paths).drop cut.val).sum) :
    (∀ label, paths.positions cut.val label = candidate label) ∧
      prefixLower + suffixLower ≤ ringPaidCost paths := by
  have atCut (label : Fin routes) : paths.positions cut.val label = candidate label := by
    have forward := (ring_paid_arc_passes_reachability graph paths cut label).1
    rw [(paths.legal cut label).2.1] at forward
    let prior : Fin length := ⟨cut.val - 1, by have within := cut.isLt; omega⟩
    have next : prior.val + 1 = cut.val := by
      dsimp [prior]
      omega
    have backward := (ring_paid_arc_passes_reachability graph paths prior label).2
    rw [(paths.legal prior label).2.2, next] at backward
    exact unique label _ forward backward
  refine ⟨atCut, ?_⟩
  let rows := ringPaidRows paths
  have paid : (rows.take cut.val).sum + (rows.drop cut.val).sum = ringPaidCost paths := by
    rw [← List.sum_append, List.take_append_drop]
    rfl
  have prefixBound := prefixSound atCut
  have suffixBound := suffixSound atCut
  change prefixLower ≤ (rows.take cut.val).sum at prefixBound
  change suffixLower ≤ (rows.drop cut.val).sum at suffixBound
  omega

def ringInterfaceMoves {steps states : Nat}
    (weight : Fin steps → Fin states → Fin states → Option Int)
    (previous : Fin states → Option Int) (step : Fin steps) (target : Fin states) : List Int :=
  ((List.ofFn fun source =>
    (previous source).bind fun prefixCost =>
      (weight step source target).map (prefixCost + ·))).filterMap id

def ringInterfaceMin {steps states : Nat}
    (weight : Fin steps → Fin states → Fin states → Option Int) (start : Fin states) :
    Nat → Fin states → Option Int
  | 0, state => if state = start then some 0 else none
  | layer + 1, state =>
    if inside : layer < steps then
      (ringInterfaceMoves weight (ringInterfaceMin weight start layer) ⟨layer, inside⟩ state).min?
    else none

def ringInterfacePaidPrefix (pay : Nat → Int) : Nat → Int
  | 0 => 0
  | layer + 1 => ringInterfacePaidPrefix pay layer + pay layer

theorem ring_interface_table_lower_bound {steps states : Nat}
    (weight : Fin steps → Fin states → Fin states → Option Int)
    (positions : Nat → Fin states) (pay : Nat → Int)
    (edges : ∀ step : Fin steps, ∃ lower,
      weight step (positions step.val) (positions (step.val + 1)) = some lower ∧ lower ≤ pay step.val)
    (layer : Nat) (inside : layer ≤ steps) :
    ∃ lower, ringInterfaceMin weight (positions 0) layer (positions layer) = some lower ∧
      lower ≤ ringInterfacePaidPrefix pay layer := by
  induction layer with
  | zero => exact ⟨0, by simp [ringInterfaceMin], by simp [ringInterfacePaidPrefix]⟩
  | succ layer previous =>
    have beforeEnd : layer < steps := by omega
    let step : Fin steps := ⟨layer, beforeEnd⟩
    obtain ⟨prefixCost, prefixFound, prefixLower⟩ := previous (by omega)
    obtain ⟨localCost, localFound, localLower⟩ := edges step
    let candidates := ringInterfaceMoves weight (ringInterfaceMin weight (positions 0) layer)
      step (positions (layer + 1))
    have paidCandidate : prefixCost + localCost ∈ candidates := by
      apply List.mem_filterMap.mpr
      refine ⟨some (prefixCost + localCost), List.mem_ofFn.mpr ?_, rfl⟩
      exact ⟨positions layer, by simpa [step, prefixFound] using localFound⟩
    cases scanned : candidates.min? with
    | none =>
      have empty := List.min?_eq_none_iff.mp scanned
      simp [empty] at paidCandidate
    | some lower =>
      refine ⟨lower, ?_, ?_⟩
      · simpa [ringInterfaceMin, beforeEnd, step, candidates] using scanned
      · have minimum := (List.min?_eq_some_iff.mp scanned).2 _ paidCandidate
        change localCost ≤ pay layer at localLower
        rw [ringInterfacePaidPrefix]
        omega
