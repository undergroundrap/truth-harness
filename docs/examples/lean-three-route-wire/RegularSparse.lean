/- A sparse suffix table needs a checked entry for every successor of every
listed state. A present but infeasible cell is distinct from a missing cell. -/
def rwPartialCell {State : Type} [DecidableEq State]
    (row : List (State × Option Int)) (state : State) : Option (Option Int) :=
  (row.find? fun entry => decide (entry.1 = state)).map Prod.snd

def rwFloorHolds (bound : Option Int) (cost : Int) : Prop :=
  ∃ value, bound = some value ∧ value ≤ cost

def rwFloorStep (bound : Option Int) (charge : Int) (next : Option Int) : Bool :=
  match next, bound with
  | none, _ => true
  | some t, some b => decide (b ≤ charge + t)
  | some _, none => false

private theorem rw_floor_step_sound (bound next : Option Int) (charge cost : Int)
    (checked : rwFloorStep bound charge next = true) (tail : rwFloorHolds next cost) :
    rwFloorHolds bound (charge + cost) := by
  obtain ⟨value, rfl, capped⟩ := tail
  cases bound with
  | none => simp [rwFloorStep] at checked
  | some base =>
    simp only [rwFloorStep, decide_eq_true_eq] at checked
    exact ⟨base, rfl, by omega⟩

private theorem rw_partial_cell_member {State : Type} [DecidableEq State]
    (row : List (State × Option Int)) (state : State) (value : Option Int)
    (found : rwPartialCell row state = some value) : (state, value) ∈ row := by
  unfold rwPartialCell at found
  cases located : (row.find? fun entry => decide (entry.1 = state)) with
  | none => simp [located] at found
  | some entry =>
    rcases entry with ⟨key, cost⟩
    have decision := List.find?_some located
    have keyEq : key = state := of_decide_eq_true decision
    have valueEq : cost = value := by simpa only [located, Option.map_some, Prod.snd, Option.some.injEq] using found
    subst key
    subst cost
    exact List.mem_of_find?_eq_some located

def rwPartialEntryCheck {State : Type} [DecidableEq State]
    (moves : State → List (State × Int)) (next : List (State × Option Int)) (entry : State × Option Int) : Bool :=
  (moves entry.1).all fun move =>
    match rwPartialCell next move.1 with
    | none => false
    | some value => rwFloorStep entry.2 move.2 value

def rwPartialCheck {State : Type} [DecidableEq State] (finish : State → Option Int) :
    List (State → List (State × Int)) → List (List (State × Option Int)) → Bool
  | [], [layer] => layer.all fun entry => rwFloorStep entry.2 0 (finish entry.1)
  | moves :: rest, layer :: next :: pending =>
    layer.all (rwPartialEntryCheck moves next) &&
      rwPartialCheck finish rest (next :: pending)
  | _, _ => false

theorem rw_sparse_suffix_sound {State : Type} [DecidableEq State]
    (finish : State → Option Int) (stages : List (State → List (State × Int)))
    (first : List (State × Option Int)) (pending : List (List (State × Option Int)))
    (checked : rwPartialCheck finish stages (first :: pending) = true)
    (state : State) (value : Option Int) (found : rwPartialCell first state = some value)
    (cost : Int) (feasible : RWAcceptedSuffix finish stages state cost) :
    rwFloorHolds value cost := by
  induction stages generalizing state value first pending cost with
  | nil =>
    cases pending with
    | cons next rest => simp [rwPartialCheck] at checked
    | nil =>
      have member := rw_partial_cell_member first state value found
      have base := List.all_eq_true.mp checked (state, value) member
      cases feasible with
      | stop reached =>
        have bound := rw_floor_step_sound value (finish state) 0 _ base
          ⟨_, reached, Int.le_refl _⟩
        simpa only [Int.zero_add] using bound
  | cons moves remaining ih =>
    cases pending with
    | nil => simp [rwPartialCheck] at checked
    | cons next tail =>
      simp only [rwPartialCheck, Bool.and_eq_true] at checked
      have member := rw_partial_cell_member first state value found
      have before := List.all_eq_true.mp checked.1 (state, value) member
      unfold rwPartialEntryCheck at before
      cases feasible with
      | @step _ _ _ successor charge suffixCost present suffix =>
        have move := List.all_eq_true.mp before (successor, charge) present
        cases lookup : rwPartialCell next successor with
        | none => simp [lookup] at move
        | some nextValue =>
          have nextChecked : rwFloorStep value charge nextValue = true := by simpa only [lookup] using move
          exact rw_floor_step_sound value nextValue charge suffixCost nextChecked
            (ih next tail checked.2 successor nextValue lookup suffixCost suffix)

theorem rw_partial_check_cons {State : Type} [DecidableEq State]
    (done : State → Option Int) (moves : State → List (State × Int))
    (rest : List (State → List (State × Int))) (layer next : List (State × Option Int))
    (pending : List (List (State × Option Int)))
    (entries : layer.all (rwPartialEntryCheck moves next) = true)
    (tail : rwPartialCheck done rest (next :: pending) = true) :
    rwPartialCheck done (moves :: rest) (layer :: next :: pending) = true := by
  simp only [rwPartialCheck, Bool.and_eq_true]
  exact ⟨entries, tail⟩


structure RWBranchedState where
  port0 : Nat
  port1 : Nat
  port2 : Nat
  phase : RWGraphPhase
  deriving DecidableEq

def rwBranchedAt (query : RegularWireQuery) (state : RWBranchedState) : RegularWireQuery :=
  { query with source0 := state.port0, source1 := state.port1, source2 := state.port2 }

def rwBranchedLater (query : RegularWireQuery) (cut : Nat) : RegularWireQuery :=
  { query with edges := rwRightEdges query.edges cut }

def rwBranchedKey (bridge : RWGraphBridge) (phase : RWGraphPhase) : RWBranchedState :=
  ⟨bridge.lane0.wire.destination, bridge.lane1.wire.destination, bridge.lane2.wire.destination, phase⟩

def rwBranchedTerminal : RWBranchedState := ⟨0, 0, 0, rwPackPhase 0 0 0⟩

def rwBranchedDone (_ : RWBranchedState) : Option Int := some 0

def rwCrossingTuples (edges : List RegularWireArc) (cut : Nat) : List RWGraphBridge :=
  (rwCrossingEdges edges 0 cut).flatMap fun a =>
    (rwCrossingEdges edges 1 cut).flatMap fun b =>
      (rwCrossingEdges edges 2 cut).filterMap fun c =>
        if decide (a.wire.origin ≠ b.wire.origin ∧ a.wire.origin ≠ c.wire.origin ∧ b.wire.origin ≠ c.wire.origin) &&
          decide (a.wire.destination ≠ b.wire.destination ∧ a.wire.destination ≠ c.wire.destination ∧
            b.wire.destination ≠ c.wire.destination)
        then some ⟨cut, a, b, c⟩ else none

private theorem rw_crossing_tuples_cover (edges : List RegularWireArc) (bridge : RWGraphBridge)
    (a : bridge.lane0 ∈ rwCrossingEdges edges 0 bridge.cut) (b : bridge.lane1 ∈ rwCrossingEdges edges 1 bridge.cut)
    (c : bridge.lane2 ∈ rwCrossingEdges edges 2 bridge.cut) (ports : RWDistinctCrossingPorts bridge) :
    bridge ∈ rwCrossingTuples edges bridge.cut := by
  obtain ⟨cut, a0, a1, a2⟩ := bridge
  have origins : a0.wire.origin ≠ a1.wire.origin ∧ a0.wire.origin ≠ a2.wire.origin ∧
      a1.wire.origin ≠ a2.wire.origin := ports.1
  have destinations : a0.wire.destination ≠ a1.wire.destination ∧ a0.wire.destination ≠ a2.wire.destination ∧
      a1.wire.destination ≠ a2.wire.destination := ports.2
  exact List.mem_flatMap.mpr ⟨a0, a, List.mem_flatMap.mpr ⟨a1, b, List.mem_filterMap.mpr
    ⟨a2, c, by simp [origins, destinations]⟩⟩⟩

def rwBranchedMove (query : RegularWireQuery) (bridge : RWGraphBridge) (triple : RWLocalTriple) :
    RWBranchedState × Int :=
  let move := rwGraphBridgeMove query bridge triple
  (rwBranchedKey bridge move.1, move.2)

def rwBranchedStep (query : RegularWireQuery) (cut : Nat) (state : RWBranchedState) : List (RWBranchedState × Int) :=
  let active := rwBranchedAt query state
  (rwCrossingTuples query.edges cut).flatMap fun bridge =>
    (rwJointLocal (rwGraphLeft active bridge) state.phase).map (rwBranchedMove query bridge)

def rwBranchedEnd (query : RegularWireQuery) (state : RWBranchedState) : List (RWBranchedState × Int) :=
  (rwGraphEnd (rwBranchedAt query state) state.phase).map fun entry => (rwBranchedTerminal, entry.2)

def rwBranchedStages (query : RegularWireQuery) : List Nat → List (RWBranchedState → List (RWBranchedState × Int))
  | [] => [rwBranchedEnd query]
  | cut :: rest => rwBranchedStep query cut :: rwBranchedStages (rwBranchedLater query cut) rest

def rwBranchedAdjacent (query : RegularWireQuery) (cut : Nat) : List Nat → Bool
  | [] => true
  | next :: _ => decide (cut < next) &&
    query.edges.all (fun edge => decide (cut < edge.wire.origin ∨ edge.wire.destination ≤ next))

def rwBranchedPlan (query : RegularWireQuery) : List Nat → Bool
  | [] => true
  | cut :: rest => decide (cut < query.target0 ∧ cut < query.target1 ∧ cut < query.target2) &&
    rwBranchedAdjacent query cut rest && rwBranchedPlan (rwBranchedLater query cut) rest

def RWStartsBefore (query : RegularWireQuery) : List Nat → Prop
  | [] => True
  | cut :: _ => query.source0 ≤ cut ∧ query.source1 ≤ cut ∧ query.source2 ≤ cut

def RWBranchedShape (query : RegularWireQuery) : Prop :=
  RWGoodShape query ∧ ∀ edge ∈ query.edges, edge.wire.destination < query.vertexCount

def rwBranchedShapeCheck (query : RegularWireQuery) : Bool :=
  rwGraphShapeCheck query && query.edges.all (fun edge => decide (edge.wire.destination < query.vertexCount))

private theorem rw_crossing_in_range (query : RegularWireQuery) (shape : RWBranchedShape query)
    (cut lane : Nat) (edge : RegularWireArc) (listed : edge ∈ rwCrossingEdges query.edges lane cut) :
    edge.wire.origin < query.vertexCount := by
  have member := (List.mem_filter.mp listed).1
  exact Nat.lt_trans (shape.1.1 edge member) (shape.2 edge member)

private theorem rw_crossing_to_next (query : RegularWireQuery) (cut next : Nat) (rest : List Nat)
    (adjacent : rwBranchedAdjacent query cut (next :: rest) = true) (lane : Nat) (edge : RegularWireArc)
    (listed : edge ∈ rwCrossingEdges query.edges lane cut) : edge.wire.destination ≤ next := by
  simp only [rwBranchedAdjacent, Bool.and_eq_true, decide_eq_true_eq] at adjacent
  obtain ⟨found, owned⟩ := List.mem_filter.mp listed
  simp only [Bool.and_eq_true, decide_eq_true_eq] at owned
  have choice := of_decide_eq_true (List.all_eq_true.mp adjacent.2 edge found)
  rcases choice with later | bound
  · exact False.elim (Nat.not_lt_of_ge owned.2.1 later)
  · exact bound

theorem rw_branched_stages_cover (query : RegularWireQuery) (cuts : List Nat)
    (shape : RWBranchedShape query) (plan : rwBranchedPlan query cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (state : RWBranchedState) (starts : RWStartsBefore (rwBranchedAt query state) cuts)
    (wire : RWGraphWire (rwBranchedAt query state) state.phase) (accepts : rwWirePasses wire) :
    RWAcceptedSuffix rwBranchedDone (rwBranchedStages query cuts) state (rwWireCost wire) := by
  induction cuts generalizing query state with
  | nil =>
    let active := rwBranchedAt query state
    have activeShape : RWGoodShape active := shape.1
    have terminalMove : (rwPackPhase 0 0 0, rwWireCost wire) ∈ rwGraphEnd active state.phase := by
      unfold rwGraphEnd rwGraphEndFromTriples
      exact List.mem_filterMap.mpr ⟨_, rw_joint_local_covers activeShape wire,
        ite_eq_left accepts⟩
    have member : (rwBranchedTerminal, rwWireCost wire) ∈ rwBranchedEnd query state :=
      List.mem_map.mpr ⟨_, terminalMove, rfl⟩
    change RWAcceptedSuffix rwBranchedDone [rwBranchedEnd query] state (rwWireCost wire)
    simpa using (RWAcceptedSuffix.step member
      (RWAcceptedSuffix.stop (finish := rwBranchedDone) (state := rwBranchedTerminal) (cost := 0) rfl))
  | cons cut rest ih =>
    simp only [rwBranchedPlan, Bool.and_eq_true, decide_eq_true_eq] at plan
    obtain ⟨⟨ends, adjacency⟩, tailPlan⟩ := plan
    obtain ⟨bridge, cutEq, arc0, arc1, arc2, ports, left, right, cost, acceptance⟩ :=
      rw_branched_separator_covers (rwBranchedAt query state) cut state.phase wire
        starts ends shape.1 dfa0 dfa1 dfa2
    subst cut
    let next := rwBranchedKey bridge (rwBranchState left)
    let liveQuery := rwBranchedLater query bridge.cut
    let nextWire : RWGraphWire (rwBranchedAt liveQuery next) next.phase := right
    have following : RWStartsBefore (rwBranchedAt liveQuery next) rest := by
      cases rest with
      | nil => trivial
      | cons limit rest =>
        exact ⟨rw_crossing_to_next query bridge.cut limit rest adjacency 0 bridge.lane0 arc0,
          rw_crossing_to_next query bridge.cut limit rest adjacency 1 bridge.lane1 arc1,
          rw_crossing_to_next query bridge.cut limit rest adjacency 2 bridge.lane2 arc2⟩
    have laterShape : RWBranchedShape liveQuery :=
      ⟨⟨fun edge listed => shape.1.1 edge (List.mem_filter.mp listed).1, shape.1.2⟩,
        fun edge listed => shape.2 edge (List.mem_filter.mp listed).1⟩
    have leftShape : RWGoodShape (rwGraphLeft (rwBranchedAt query state) bridge) :=
      ⟨fun edge listed => shape.1.1 edge (List.mem_filter.mp listed).1,
        rw_crossing_in_range query shape bridge.cut 0 bridge.lane0 arc0,
        rw_crossing_in_range query shape bridge.cut 1 bridge.lane1 arc1,
        rw_crossing_in_range query shape bridge.cut 2 bridge.lane2 arc2⟩
    let triple : RWLocalTriple := ⟨⟨left.v0, left.end0, left.c0⟩, ⟨left.v1, left.end1, left.c1⟩,
      ⟨left.v2, left.end2, left.c2⟩⟩
    have step : (next, rwWireCost left + rwCrossingFee bridge) ∈ rwBranchedStep query bridge.cut state := by
      unfold rwBranchedStep
      refine List.mem_flatMap.mpr ⟨bridge, rw_crossing_tuples_cover query.edges bridge arc0 arc1 arc2 ports,
        List.mem_map.mpr ⟨triple, rw_joint_local_covers leftShape left, ?_⟩⟩
      apply Prod.ext
      · rfl
      · simp only [rwBranchedMove, rwGraphBridgeMove, rwJointCost, rwWireCost, rwCrossingFee, triple]
        omega
    have later := ih liveQuery laterShape tailPlan dfa0 dfa1 dfa2 next following nextWire (acceptance accepts)
    have composed := RWAcceptedSuffix.step (moves := rwBranchedStep query bridge.cut) (state := state) step later
    have nextCost : rwWireCost nextWire = rwWireCost right := rfl
    rw [cost, ← nextCost]
    exact composed

def rwBranchedInitial (query : RegularWireQuery) : RWBranchedState :=
  ⟨query.source0, query.source1, query.source2, rwGraphInitial query⟩

theorem rw_branched_table_lower (query : RegularWireQuery) (cuts : List Nat)
    (shape : rwBranchedShapeCheck query = true) (plan : rwBranchedPlan query cuts = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true) (starts : RWStartsBefore query cuts)
    (first : List (RWBranchedState × Option Int)) (pending : List (List (RWBranchedState × Option Int)))
    (checked : rwPartialCheck rwBranchedDone (rwBranchedStages query cuts) (first :: pending) = true)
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
  have feasible := rw_branched_stages_cover query cuts good plan dfa0 dfa1 dfa2 start starts wire ⟨yes0, yes1, yes2⟩
  obtain ⟨value, equal, lower⟩ := rw_sparse_suffix_sound rwBranchedDone (rwBranchedStages query cuts) first pending
    checked start (some bound) root (rwWireCost wire) feasible
  cases equal
  exact lower
