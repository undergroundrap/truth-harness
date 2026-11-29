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
  sorry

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
  sorry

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
  sorry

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
  sorry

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
  sorry

theorem triple_agreement_iff_anchored {count : Nat} (width : Int)
    (sources targets : Fin count → Int) (keep : Fin count → Prop)
    (anchor : Fin count) (kept : keep anchor) (positive : 0 < width) :
    (∀ a b c, keep a → keep b → keep c →
      (forwardOffset width (sources a) (sources b) < forwardOffset width (sources a) (sources c) ↔
       forwardOffset width (targets a) (targets b) < forwardOffset width (targets a) (targets c))) ↔
    (∀ b c, keep b → keep c →
      (forwardOffset width (sources anchor) (sources b) < forwardOffset width (sources anchor) (sources c) ↔
       forwardOffset width (targets anchor) (targets b) < forwardOffset width (targets anchor) (targets c))) := by
  sorry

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
  sorry

theorem ring_vertex_price_discount_lower_bound {width length routes : Nat}
    (graph : Fin length → List (RingArc width))
    (paths : RingPathFamily (routes := routes) graph)
    (price : Fin length → Fin width → Int) (lower : Int)
    (nonnegative : ∀ t v, 0 ≤ price t v)
    (pricedLower : lower ≤ ringScheduleCost
      (fun t i => (paths.move t i).cost + price t (paths.move t i).destination)) :
    lower - ringScheduleCost price ≤ ringPaidCost paths := by
  sorry

theorem ring_price_mixture_ceiling {families vertices : Nat}
    (weight cost : Fin families → Int) (price : Fin vertices → Int)
    (excess : Fin families → Fin vertices → Int) (lower : Int)
    (weightNonnegative : ∀ i, 0 ≤ weight i) (priceNonnegative : ∀ j, 0 ≤ price j)
    (averageCapacity : ∀ j, (List.ofFn fun i => weight i * excess i j).sum ≤ 0)
    (belowEachFamily : ∀ i, lower ≤ cost i + (List.ofFn fun j => price j * excess i j).sum) :
    (List.ofFn weight).sum * lower ≤ (List.ofFn fun i => weight i * cost i).sum := by
  sorry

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
  sorry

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
  sorry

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
  sorry
