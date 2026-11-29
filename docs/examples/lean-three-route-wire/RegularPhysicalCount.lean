structure RWPhysicalTrace where
  lane0 : List Nat
  lane1 : List Nat
  lane2 : List Nat
  deriving DecidableEq

def rwTraceEmpty : RWPhysicalTrace := ⟨[], [], []⟩

def rwTraceAppend (front tail : RWPhysicalTrace) : RWPhysicalTrace :=
  ⟨front.lane0 ++ tail.lane0, front.lane1 ++ tail.lane1, front.lane2 ++ tail.lane2⟩

structure RWTraceEvent where
  move : RWBranchedState × Int
  path : RWPhysicalTrace

def rwTraceStep (query : RegularWireQuery) (cut : Nat) (state : RWBranchedState) : List RWTraceEvent :=
  (rwLaneSections query query.dfa0 0 state.port0 (rwPhase0 state.phase) cut).flatMap fun a =>
    (rwLaneSections query query.dfa1 1 state.port1 (rwPhase1 state.phase) cut).flatMap fun b =>
      (rwLaneSections query query.dfa2 2 state.port2 (rwPhase2 state.phase) cut).filterMap fun c =>
        if (a.before ++ b.before ++ c.before).Nodup ∧
          a.destination ≠ b.destination ∧ a.destination ≠ c.destination ∧ b.destination ≠ c.destination then
          some ⟨rwSectionMove a b c, ⟨a.before, b.before, c.before⟩⟩ else none

def rwTraceEnd (query : RegularWireQuery) (state : RWBranchedState) : List RWTraceEvent :=
  (rwJointLocal (rwBranchedAt query state) state.phase).filterMap fun triple =>
    if triple.lane0.finalState ∈ query.dfa0.accepting ∧ triple.lane1.finalState ∈ query.dfa1.accepting ∧
      triple.lane2.finalState ∈ query.dfa2.accepting then
      some ⟨(rwBranchedTerminal, rwJointCost triple), ⟨triple.lane0.vertices, triple.lane1.vertices, triple.lane2.vertices⟩⟩
    else none

def rwTraceStages (query : RegularWireQuery) : List Nat → List (RWBranchedState → List RWTraceEvent)
  | [] => [rwTraceEnd query]
  | cut :: rest => rwTraceStep query cut :: rwTraceStages (rwBranchedLater query cut) rest

def rwTraceProjection (events : List (RWBranchedState → List RWTraceEvent)) :
    List (RWBranchedState → List (RWBranchedState × Int)) :=
  events.map fun stage state => (stage state).map RWTraceEvent.move

private theorem rw_move_projects (query : RegularWireQuery) (cut : Nat) (state : RWBranchedState) :
    (rwTraceStep query cut state).map RWTraceEvent.move = rwTransitStep query cut state := by
  simp only [rwTraceStep, rwTransitStep, List.map_flatMap, List.map_filterMap]
  congr 1
  funext a
  congr 1
  funext b
  congr 1
  funext c
  split <;> rfl

private theorem rw_end_projects (query : RegularWireQuery) (state : RWBranchedState) :
    (rwTraceEnd query state).map RWTraceEvent.move = rwBranchedEnd query state := by
  simp only [rwTraceEnd, rwBranchedEnd, rwGraphEnd, rwGraphEndFromTriples, List.map_filterMap]
  congr 1
  funext triple
  change Option.map RWTraceEvent.move (if _ then some _ else none) =
    Option.map (fun entry : RWGraphPhase × Int => (rwBranchedTerminal, entry.2)) (if _ then some _ else none)
  by_cases accepts : triple.lane0.finalState ∈ query.dfa0.accepting ∧
      triple.lane1.finalState ∈ query.dfa1.accepting ∧ triple.lane2.finalState ∈ query.dfa2.accepting <;>
    simp [rwBranchedAt, accepts]

theorem rw_trace_projects (query : RegularWireQuery) (cuts : List Nat) :
    rwTraceProjection (rwTraceStages query cuts) = rwTransitStages query cuts := by
  induction cuts generalizing query with
  | nil =>
    exact congrArg (fun f => [f]) (funext (rw_end_projects query))
  | cons cut rest ih =>
    change (fun state => (rwTraceStep query cut state).map RWTraceEvent.move) ::
      rwTraceProjection (rwTraceStages (rwBranchedLater query cut) rest) =
      rwTransitStep query cut :: rwTransitStages (rwBranchedLater query cut) rest
    rw [funext (rw_move_projects query cut), ih]

def rwTraceCosts (finish : RWBranchedState → Option Int) :
    List (RWBranchedState → List RWTraceEvent) → RWBranchedState → Int → List RWPhysicalTrace
  | [], state, total => if finish state = some total then [rwTraceEmpty] else []
  | moves :: rest, state, total => (moves state).flatMap fun step =>
      (rwTraceCosts finish rest step.move.1 (total - step.move.2)).map (rwTraceAppend step.path)

theorem rw_trace_length (finish : RWBranchedState → Option Int)
    (events : List (RWBranchedState → List RWTraceEvent)) (state : RWBranchedState) (total : Int) :
    (rwTraceCosts finish events state total).length = rwExactSuffixCount finish (rwTraceProjection events) state total := by
  induction events generalizing state total with
  | nil =>
    simp [rwTraceCosts, rwTraceProjection, rwExactSuffixCount]
    split <;> rfl
  | cons moves rest ih =>
    simp [rwTraceCosts, rwTraceProjection, rwExactSuffixCount, List.length_flatMap, List.map_map, ih, Function.comp_def]

theorem rw_trace_covers (query : RegularWireQuery) (cuts : List Nat)
    (shape : RWBranchedShape query) (ends : rwTransitEnds query cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (state : RWBranchedState) (wire : RWGraphWire (rwBranchedAt query state) state.phase) (accepts : rwWirePasses wire) :
    ⟨wire.v0, wire.v1, wire.v2⟩ ∈ rwTraceCosts rwBranchedDone (rwTraceStages query cuts) state (rwWireCost wire) := by
  induction cuts generalizing query state with
  | nil =>
    let trace : RWPhysicalTrace := ⟨wire.v0, wire.v1, wire.v2⟩
    let event : RWTraceEvent := ⟨(rwBranchedTerminal, rwWireCost wire), trace⟩
    have active : RWGoodShape (rwBranchedAt query state) := shape.1
    have present : event ∈ rwTraceEnd query state := by
      unfold rwTraceEnd
      exact List.mem_filterMap.mpr ⟨_, rw_joint_local_covers active wire, ite_eq_left accepts⟩
    change trace ∈ (rwTraceEnd query state).flatMap _
    exact List.mem_flatMap.mpr ⟨event, present,
      by simp [event, trace, rwTraceCosts, rwBranchedDone, rwTraceAppend, rwTraceEmpty]⟩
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
    let event : RWTraceEvent := ⟨rwSectionMove a b c, ⟨a.before, b.before, c.before⟩⟩
    let next := event.move.1
    have present : event ∈ rwTraceStep query cut state := by
      unfold rwTraceStep
      exact List.mem_flatMap.mpr ⟨a, first, List.mem_flatMap.mpr ⟨b, second, List.mem_filterMap.mpr
        ⟨c, third, ite_eq_left ⟨capacity.1, destinations.1, destinations.2.1, destinations.2.2⟩⟩⟩⟩
    let frame := rwBranchedLater query cut
    have decoded := rw_unpack_phase a.state b.state c.state bound0 bound1 bound2
    let nextWire : RWGraphWire (rwBranchedAt frame next) next.phase :=
      ⟨suffix0, suffix1, suffix2, cost0, cost1, cost2, wire.end0, wire.end1, wire.end2,
        by simpa only [next, event, rwSectionMove, decoded.1, frame, rwBranchedLater, active, rwBranchedAt] using path0,
        by simpa only [next, event, rwSectionMove, decoded.2.1, frame, rwBranchedLater, active, rwBranchedAt] using path1,
        by simpa only [next, event, rwSectionMove, decoded.2.2, frame, rwBranchedLater, active, rwBranchedAt] using path2,
        capacity.2⟩
    have frameShape : RWBranchedShape frame :=
      ⟨⟨fun edge listed => shape.1.1 edge (List.mem_filter.mp listed).1, shape.1.2⟩,
        fun edge listed => shape.2 edge (List.mem_filter.mp listed).1⟩
    have later := ih frame frameShape ends.2 dfa0 dfa1 dfa2 next nextWire accepts
    have residual : rwWireCost wire - event.move.2 = rwWireCost nextWire := by
      simp only [rwWireCost, nextWire, event, rwSectionMove]
      omega
    change (⟨wire.v0, wire.v1, wire.v2⟩ : RWPhysicalTrace) ∈
      (rwTraceStep query cut state).flatMap fun first =>
        (rwTraceCosts rwBranchedDone (rwTraceStages frame rest) first.move.1 (rwWireCost wire - first.move.2)).map
          (rwTraceAppend first.path)
    refine List.mem_flatMap.mpr ⟨event, present, ?_⟩
    rw [residual]
    exact List.mem_map.mpr ⟨⟨suffix0, suffix1, suffix2⟩, later, by simp only [event, rwTraceAppend, vertices0, vertices1, vertices2]⟩

def RWPhysicalTraceFeasible (query : RegularWireQuery) (total : Int) (trace : RWPhysicalTrace) : Prop :=
  ∃ c0 c1 c2,
    rwAcceptsPath query query.dfa0 0 query.source0 query.target0 trace.lane0 c0 ∧
    rwAcceptsPath query query.dfa1 1 query.source1 query.target1 trace.lane1 c1 ∧
    rwAcceptsPath query query.dfa2 2 query.source2 query.target2 trace.lane2 c2 ∧
    (trace.lane0 ++ trace.lane1 ++ trace.lane2).Nodup ∧ c0 + c1 + c2 = total

def RWPhysicalMultiplicityAtMost (query : RegularWireQuery) (total : Int) (count : Nat) : Prop :=
  ∀ traces : List RWPhysicalTrace, traces.Nodup → (∀ trace ∈ traces, RWPhysicalTraceFeasible query total trace) →
    traces.length ≤ count

theorem rw_checked_count_gives_physical_upper (query : RegularWireQuery) (cuts : List Nat) (total : Int) (count : Nat)
    (shape : rwBranchedShapeCheck (rwForgetLastTwoLanguages query) = true)
    (ends : rwTransitEnds (rwForgetLastTwoLanguages query) cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true)
    (checked : rwExactSuffixCount rwBranchedDone (rwTransitStages (rwForgetLastTwoLanguages query) cuts)
      (rwBranchedInitial (rwForgetLastTwoLanguages query)) total = count) : RWPhysicalMultiplicityAtMost query total count := by
  let relaxed := rwForgetLastTwoLanguages query
  let root := rwBranchedInitial relaxed
  let cover := rwTraceCosts rwBranchedDone (rwTraceStages relaxed cuts) root total
  have size : cover.length = count := by
    unfold cover
    rw [rw_trace_length, rw_trace_projects]
    exact checked
  intro traces unique feasible
  have included : traces ⊆ cover := by
    intro trace present
    obtain ⟨c0, c1, c2, h0, h1, h2, capacity, cost⟩ := feasible trace present
    obtain ⟨end0, accept0, path0⟩ := h0
    obtain ⟨_, _, path1⟩ := h1
    obtain ⟨_, _, path2⟩ := h2
    have table1 : rwGraphDfaCheck relaxed.dfa1 = true := rfl
    have table2 : rwGraphDfaCheck relaxed.dfa2 = true := rfl
    obtain ⟨phase0, phase1, phase2⟩ := rw_unpack_phase _ _ _
      (rw_graph_initial_bounded relaxed.dfa0 dfa0) (rw_graph_initial_bounded relaxed.dfa1 table1)
      (rw_graph_initial_bounded relaxed.dfa2 table2)
    have phase0Eq : rwPhase0 root.phase = query.dfa0.initial := phase0
    have phase1Eq : rwPhase1 root.phase = 0 := phase1
    have phase2Eq : rwPhase2 root.phase = 0 := phase2
    let wire : RWGraphWire (rwBranchedAt relaxed root) root.phase :=
      ⟨trace.lane0, trace.lane1, trace.lane2, c0, c1, c2, end0, 0, 0,
        by rw [phase0Eq]; exact path0,
        by rw [phase1Eq]; exact rw_erase_lane_language path1,
        by rw [phase2Eq]; exact rw_erase_lane_language path2, capacity⟩
    simp only [rwBranchedShapeCheck, Bool.and_eq_true] at shape
    have good : RWBranchedShape relaxed :=
      ⟨rw_graph_shape_sound relaxed shape.1, fun edge found => of_decide_eq_true (List.all_eq_true.mp shape.2 edge found)⟩
    have smaller := rw_trace_covers relaxed cuts good ends dfa0 table1 table2 root wire
      ⟨accept0, by change 0 ∈ rwUnitDfa.accepting; simp [rwUnitDfa],
        by change 0 ∈ rwUnitDfa.accepting; simp [rwUnitDfa]⟩
    simpa only [cover, rwWireCost, wire, cost] using smaller
  simpa only [size] using unique.length_le_of_subset included
