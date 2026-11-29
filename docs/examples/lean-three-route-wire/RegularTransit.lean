structure RWSection where
  before : List Nat
  destination : Nat
  state : Nat
  charge : Int

def rwLaneSections (query : RegularWireQuery) (dfa : RegularWireDFA)
    (lane source start cut : Nat) : List RWSection :=
  if cut < source then [⟨[], source, start, 0⟩]
  else (rwCrossingEdges query.edges lane cut).flatMap fun bridge =>
    (rwEnumerateWords (rwLeftEdges query.edges cut) lane bridge.wire.origin query.vertexCount source).map fun word =>
      ⟨word.vertices, bridge.wire.destination,
        rwNext query.alphabet dfa (rwRunWord query.alphabet dfa start word.labels) bridge.symbol,
        word.cost + bridge.wire.cost⟩

theorem rw_section_covers (query : RegularWireQuery) (shape : RWBranchedShape query) (dfa : RegularWireDFA)
    (tables : rwGraphDfaCheck dfa = true) {lane source start target finish : Nat}
    {vertices : List Nat} {cost : Int}
    (route : RegularWirePath query.edges query.alphabet dfa lane source start target finish vertices cost)
    (inRange : start < 3) (cut : Nat) (endAfter : cut < target) :
    ∃ piece ∈ rwLaneSections query dfa lane source start cut,
      ∃ suffix suffixCost, piece.state < 3 ∧
        RegularWirePath (rwRightEdges query.edges cut) query.alphabet dfa lane piece.destination piece.state
          target finish suffix suffixCost ∧
        vertices = piece.before ++ suffix ∧ cost = piece.charge + suffixCost := by
  by_cases carrying : cut < source
  · exact ⟨⟨[], source, start, 0⟩, by simp [rwLaneSections, carrying], vertices, cost, inRange,
      rw_project_right route cut carrying shape.1.1, rfl, by simp⟩
  · obtain ⟨bridge, listed, front, suffix, frontCost, suffixCost, entry, before, later, parts, value⟩ :=
      rw_split_at_owned_crossing route cut (Nat.le_of_not_gt carrying) endAfter shape.1.1
    have leftForward (edge : RegularWireArc) (found : edge ∈ rwLeftEdges query.edges cut) :
        edge.wire.origin < edge.wire.destination := shape.1.1 edge (List.mem_filter.mp found).1
    have length := (rw_path_forward_length before leftForward).2
    have limit := rw_crossing_in_range query shape cut lane bridge listed
    obtain ⟨word, wordListed, run⟩ := rw_path_word_enumeration_complete before leftForward query.vertexCount (by omega)
    let next := rwNext query.alphabet dfa entry bridge.symbol
    let chosen : RWSection := ⟨front, bridge.wire.destination, next, frontCost + bridge.wire.cost⟩
    have represented : chosen ∈ rwLaneSections query dfa lane source start cut := by
      simp only [rwLaneSections, ite_eq_right carrying]
      exact List.mem_flatMap.mpr ⟨bridge, listed, List.mem_map.mpr ⟨⟨front, word, frontCost⟩, wordListed,
        by simp only [chosen, next, run]⟩⟩
    exact ⟨chosen, represented, suffix, suffixCost,
      rw_next_phase_bounded query.alphabet dfa (rw_graph_dfa_bounded dfa tables) entry bridge.symbol,
      later, parts, value⟩

def rwSectionMove (a b c : RWSection) : RWBranchedState × Int :=
  (⟨a.destination, b.destination, c.destination, rwPackPhase a.state b.state c.state⟩, a.charge + b.charge + c.charge)

def rwTransitStep (query : RegularWireQuery) (cut : Nat) (state : RWBranchedState) : List (RWBranchedState × Int) :=
  (rwLaneSections query query.dfa0 0 state.port0 (rwPhase0 state.phase) cut).flatMap fun a =>
    (rwLaneSections query query.dfa1 1 state.port1 (rwPhase1 state.phase) cut).flatMap fun b =>
      (rwLaneSections query query.dfa2 2 state.port2 (rwPhase2 state.phase) cut).filterMap fun c =>
        if (a.before ++ b.before ++ c.before).Nodup ∧
          a.destination ≠ b.destination ∧ a.destination ≠ c.destination ∧ b.destination ≠ c.destination then
          some (rwSectionMove a b c) else none

def rwTransitStages (query : RegularWireQuery) : List Nat → List (RWBranchedState → List (RWBranchedState × Int))
  | [] => [rwBranchedEnd query]
  | cut :: rest => rwTransitStep query cut :: rwTransitStages (rwBranchedLater query cut) rest

def rwTransitEnds (query : RegularWireQuery) (cuts : List Nat) : Bool :=
  cuts.all (fun cut => decide (cut < query.target0 ∧ cut < query.target1 ∧ cut < query.target2))

private theorem rw_phase_bounds (state : RWGraphPhase) : rwPhase0 state < 3 ∧ rwPhase1 state < 3 ∧ rwPhase2 state < 3 := by
  have bound := state.isLt
  simp only [rwPhase0, rwPhase1, rwPhase2]
  omega

theorem rw_transit_stages_cover (query : RegularWireQuery) (cuts : List Nat)
    (shape : RWBranchedShape query) (ends : rwTransitEnds query cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (state : RWBranchedState) (wire : RWGraphWire (rwBranchedAt query state) state.phase) (accepts : rwWirePasses wire) :
    RWAcceptedSuffix rwBranchedDone (rwTransitStages query cuts) state (rwWireCost wire) := by
  induction cuts generalizing query state with
  | nil => exact rw_branched_stages_cover query [] shape rfl dfa0 dfa1 dfa2 state trivial wire accepts
  | cons cut rest ih =>
    simp only [rwTransitEnds, List.all_cons, Bool.and_eq_true, decide_eq_true_eq] at ends
    let active := rwBranchedAt query state
    have activeShape : RWBranchedShape active := shape
    have initial := rw_phase_bounds state.phase
    obtain ⟨a, first, suffix0, cost0, bound0, path0, vertices0, fee0⟩ :=
      rw_section_covers active activeShape query.dfa0 dfa0 wire.path0 initial.1 cut ends.1.1
    obtain ⟨b, second, suffix1, cost1, bound1, path1, vertices1, fee1⟩ :=
      rw_section_covers active activeShape query.dfa1 dfa1 wire.path1 initial.2.1 cut ends.1.2.1
    obtain ⟨c, third, suffix2, cost2, bound2, path2, vertices2, fee2⟩ :=
      rw_section_covers active activeShape query.dfa2 dfa2 wire.path2 initial.2.2 cut ends.1.2.2
    have capacity := rw_graph_capacity_parts a.before b.before c.before suffix0 suffix1 suffix2
      (by simpa only [vertices0, vertices1, vertices2] using wire.capacity)
    have destinations := rw_distinct_across_paths capacity.2 (rw_path_source_mem path0)
      (rw_path_source_mem path1) (rw_path_source_mem path2)
    let move := rwSectionMove a b c
    let next := move.1
    have step : (next, move.2) ∈ rwTransitStep query cut state := by
      unfold rwTransitStep
      exact List.mem_flatMap.mpr ⟨a, first, List.mem_flatMap.mpr ⟨b, second, List.mem_filterMap.mpr
        ⟨c, third, ite_eq_left ⟨capacity.1, destinations.1, destinations.2.1, destinations.2.2⟩⟩⟩⟩
    let frame := rwBranchedLater query cut
    have decoded := rw_unpack_phase a.state b.state c.state bound0 bound1 bound2
    let nextWire : RWGraphWire (rwBranchedAt frame next) next.phase :=
      ⟨suffix0, suffix1, suffix2, cost0, cost1, cost2, wire.end0, wire.end1, wire.end2,
        by simpa only [next, move, rwSectionMove, decoded.1, frame, rwBranchedLater, active, rwBranchedAt] using path0,
        by simpa only [next, move, rwSectionMove, decoded.2.1, frame, rwBranchedLater, active, rwBranchedAt] using path1,
        by simpa only [next, move, rwSectionMove, decoded.2.2, frame, rwBranchedLater, active, rwBranchedAt] using path2,
        capacity.2⟩
    have frameShape : RWBranchedShape frame :=
      ⟨⟨fun edge listed => shape.1.1 edge (List.mem_filter.mp listed).1, shape.1.2⟩,
        fun edge listed => shape.2 edge (List.mem_filter.mp listed).1⟩
    have later := ih frame frameShape ends.2 dfa0 dfa1 dfa2 next nextWire accepts
    have composed := RWAcceptedSuffix.step (moves := rwTransitStep query cut) (state := state) step later
    have total : rwWireCost wire = move.2 + rwWireCost nextWire := by
      simp only [rwWireCost, nextWire, move, rwSectionMove]
      omega
    rw [total]
    exact composed

theorem rw_transit_table_lower (query : RegularWireQuery) (cuts : List Nat)
    (shape : rwBranchedShapeCheck query = true) (ends : rwTransitEnds query cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (first : List (RWBranchedState × Option Int)) (pending : List (List (RWBranchedState × Option Int)))
    (checked : rwPartialCheck rwBranchedDone (rwTransitStages query cuts) (first :: pending) = true)
    (bound : Int) (root : rwPartialCell first (rwBranchedInitial query) = some (some bound)) : RWLowerBound query bound := by
  intro v0 v1 v2 c0 c1 c2 accept0 accept1 accept2 capacity
  obtain ⟨end0, yes0, route0⟩ := accept0
  obtain ⟨end1, yes1, route1⟩ := accept1
  obtain ⟨end2, yes2, route2⟩ := accept2
  let start := rwBranchedInitial query
  obtain ⟨initial0, initial1, initial2⟩ := rw_unpack_phase _ _ _
    (rw_graph_initial_bounded _ dfa0) (rw_graph_initial_bounded _ dfa1) (rw_graph_initial_bounded _ dfa2)
  let wire : RWGraphWire (rwBranchedAt query start) start.phase :=
    ⟨v0, v1, v2, c0, c1, c2, end0, end1, end2,
      by simpa only [start, rwBranchedInitial, rwGraphInitial, initial0, rwBranchedAt] using route0,
      by simpa only [start, rwBranchedInitial, rwGraphInitial, initial1, rwBranchedAt] using route1,
      by simpa only [start, rwBranchedInitial, rwGraphInitial, initial2, rwBranchedAt] using route2, capacity⟩
  simp only [rwBranchedShapeCheck, Bool.and_eq_true] at shape
  have good : RWBranchedShape query :=
    ⟨rw_graph_shape_sound query shape.1, fun edge found => of_decide_eq_true (List.all_eq_true.mp shape.2 edge found)⟩
  have feasible := rw_transit_stages_cover query cuts good ends dfa0 dfa1 dfa2 start wire ⟨yes0, yes1, yes2⟩
  obtain ⟨value, equal, lower⟩ := rw_sparse_suffix_sound rwBranchedDone (rwTransitStages query cuts) first pending
    checked start (some bound) root (rwWireCost wire) feasible
  cases equal
  exact lower
