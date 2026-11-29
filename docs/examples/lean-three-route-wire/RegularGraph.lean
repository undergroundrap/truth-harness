/- Three-state automata with three commodity-restricted routes.
Local words retain physical vertices while the separator table retains only
the automaton states and signed costs. A feasible route triple supplies a
transition sequence. A separate witness establishes attainment. -/

structure RWRouteWord where
  vertices : List Nat
  labels : List String
  cost : Int
  deriving DecidableEq

def rwEnumerateWords (edges : List RegularWireArc) (lane target : Nat) : Nat → Nat → List RWRouteWord
  | 0, _ => []
  | fuel + 1, vertex =>
    if vertex = target then [⟨[vertex], [], 0⟩]
    else edges.flatMap fun arc =>
      if decide (arc.wire.origin = vertex) && mwOwns lane arc.wire then
        (rwEnumerateWords edges lane target fuel arc.wire.destination).map fun word =>
          ⟨vertex :: word.vertices, arc.symbol :: word.labels, arc.wire.cost + word.cost⟩
      else []

theorem rw_path_forward_length {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (forward : ∀ arc, arc ∈ edges → arc.wire.origin < arc.wire.destination) :
    source ≤ target ∧ vertices.length + source ≤ target + 1 := by
  induction route with
  | stop vertex state => simp [Nat.add_comm]
  | advance u v target start finish symbol fee suffix mask tail listed owns valid rest prior =>
    have rise := forward ⟨⟨u, v, fee, mask⟩, symbol⟩ listed
    have endOrder := prior.1
    have enough := prior.2
    change u < v at rise
    simp only [List.length_cons]
    omega

theorem rw_path_word_enumeration_complete {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (forward : ∀ arc, arc ∈ edges → arc.wire.origin < arc.wire.destination)
    (fuel : Nat) (enough : vertices.length ≤ fuel) :
    ∃ labels, ⟨vertices, labels, cost⟩ ∈ rwEnumerateWords edges lane target fuel source ∧
      rwRunWord alphabet dfa start labels = finish := by
  induction route generalizing fuel with
  | stop vertex state =>
    cases fuel with
    | zero => simp at enough
    | succ fuel => exact ⟨[], by simp [rwEnumerateWords], rfl⟩
  | advance u v target start finish symbol fee suffix mask tail listed owns valid rest ih =>
    have rise := forward ⟨⟨u, v, fee, mask⟩, symbol⟩ listed
    have endOrder := (rw_path_forward_length rest forward).1
    change u < v at rise
    have notYet : u ≠ target := by omega
    cases fuel with
    | zero => simp at enough
    | succ fuel =>
      have tailEnough : tail.length ≤ fuel := by simpa using enough
      obtain ⟨labels, found, final⟩ := ih fuel tailEnough
      refine ⟨symbol :: labels, ?_, final⟩
      simp only [rwEnumerateWords, ite_eq_right notYet]
      apply List.mem_flatMap.mpr
      refine ⟨⟨⟨u, v, fee, mask⟩, symbol⟩, listed, ?_⟩
      simp only [owns, decide_true, Bool.true_and, ite_true]
      exact List.mem_map_of_mem found

structure RWWordTriple where
  lane0 : RWRouteWord
  lane1 : RWRouteWord
  lane2 : RWRouteWord
  deriving DecidableEq

def rwLocalWordTriples (query : RegularWireQuery) : List RWWordTriple :=
  let one := rwEnumerateWords query.edges 0 query.target0 query.vertexCount query.source0
  let two := rwEnumerateWords query.edges 1 query.target1 query.vertexCount query.source1
  let three := rwEnumerateWords query.edges 2 query.target2 query.vertexCount query.source2
  one.flatMap fun p0 => two.flatMap fun p1 => three.filterMap fun p2 =>
    if (p0.vertices ++ p1.vertices ++ p2.vertices).Nodup then some ⟨p0, p1, p2⟩ else none

abbrev RWGraphPhase := Fin 27

def rwPhase0 (state : RWGraphPhase) : Nat := state.val / 9
def rwPhase1 (state : RWGraphPhase) : Nat := (state.val / 3) % 3
def rwPhase2 (state : RWGraphPhase) : Nat := state.val % 3

def rwPackPhase (p0 p1 p2 : Nat) : RWGraphPhase :=
  ⟨(9 * p0 + 3 * p1 + p2) % 27, Nat.mod_lt _ (by decide)⟩

theorem rw_unpack_phase (p0 p1 p2 : Nat) (h0 : p0 < 3) (h1 : p1 < 3) (h2 : p2 < 3) :
    rwPhase0 (rwPackPhase p0 p1 p2) = p0 ∧
    rwPhase1 (rwPackPhase p0 p1 p2) = p1 ∧ rwPhase2 (rwPackPhase p0 p1 p2) = p2 := by
  simp only [rwPhase0, rwPhase1, rwPhase2, rwPackPhase]
  omega

private theorem rw_lookup_bounded (row : List Nat) (bounded : ∀ value ∈ row, value < 3) (index : Nat) :
    (row[index]?).getD 0 < 3 := by
  cases selected : row[index]? with
  | none => decide
  | some value =>
    exact bounded value (List.mem_iff_getElem?.mpr ⟨_, selected⟩)

theorem rw_next_phase_bounded (alphabet : List String) (dfa : RegularWireDFA)
    (bounded : ∀ row ∈ dfa.transitions, ∀ value ∈ row, value < 3) (state : Nat) (symbol : String) :
    rwNext alphabet dfa state symbol < 3 := by
  unfold rwNext
  cases selected : dfa.transitions[state]? with
  | none => simp
  | some row =>
    exact rw_lookup_bounded row (bounded row (List.mem_iff_getElem?.mpr ⟨_, selected⟩)) _

structure RWLocalLane where
  vertices : List Nat
  finalState : Nat
  cost : Int

structure RWLocalTriple where
  lane0 : RWLocalLane
  lane1 : RWLocalLane
  lane2 : RWLocalLane

def rwRunTriple (query : RegularWireQuery) (state : RWGraphPhase) (word : RWWordTriple) : RWLocalTriple :=
  ⟨⟨word.lane0.vertices, rwRunWord query.alphabet query.dfa0 (rwPhase0 state) word.lane0.labels, word.lane0.cost⟩,
   ⟨word.lane1.vertices, rwRunWord query.alphabet query.dfa1 (rwPhase1 state) word.lane1.labels, word.lane1.cost⟩,
   ⟨word.lane2.vertices, rwRunWord query.alphabet query.dfa2 (rwPhase2 state) word.lane2.labels, word.lane2.cost⟩⟩

def rwJointLocal (query : RegularWireQuery) (state : RWGraphPhase) : List RWLocalTriple :=
  (rwLocalWordTriples query).map (rwRunTriple query state)

def rwJointCost (triple : RWLocalTriple) : Int := triple.lane0.cost + triple.lane1.cost + triple.lane2.cost

structure RWGraphWire (query : RegularWireQuery) (state : RWGraphPhase) where
  v0 : List Nat
  v1 : List Nat
  v2 : List Nat
  c0 : Int
  c1 : Int
  c2 : Int
  end0 : Nat
  end1 : Nat
  end2 : Nat
  path0 : RegularWirePath query.edges query.alphabet query.dfa0 0 query.source0 (rwPhase0 state) query.target0 end0 v0 c0
  path1 : RegularWirePath query.edges query.alphabet query.dfa1 1 query.source1 (rwPhase1 state) query.target1 end1 v1 c1
  path2 : RegularWirePath query.edges query.alphabet query.dfa2 2 query.source2 (rwPhase2 state) query.target2 end2 v2 c2
  capacity : (v0 ++ v1 ++ v2).Nodup

def rwWireCost {query state} (wire : RWGraphWire query state) := wire.c0 + wire.c1 + wire.c2

def rwWirePasses {query state} (wire : RWGraphWire query state) : Prop :=
  wire.end0 ∈ query.dfa0.accepting ∧ wire.end1 ∈ query.dfa1.accepting ∧ wire.end2 ∈ query.dfa2.accepting

def RWGoodShape (query : RegularWireQuery) : Prop :=
  (∀ arc, arc ∈ query.edges → arc.wire.origin < arc.wire.destination) ∧
  query.target0 < query.vertexCount ∧ query.target1 < query.vertexCount ∧ query.target2 < query.vertexCount

theorem rw_joint_local_covers {query : RegularWireQuery} {state : RWGraphPhase}
    (good : RWGoodShape query) (wire : RWGraphWire query state) :
    ⟨⟨wire.v0, wire.end0, wire.c0⟩, ⟨wire.v1, wire.end1, wire.c1⟩, ⟨wire.v2, wire.end2, wire.c2⟩⟩ ∈
      rwJointLocal query state := by
  have forward := good.1
  have lengths0 := (rw_path_forward_length wire.path0 forward).2
  have lengths1 := (rw_path_forward_length wire.path1 forward).2
  have lengths2 := (rw_path_forward_length wire.path2 forward).2
  have h0 := good.2.1
  have h1 := good.2.2.1
  have h2 := good.2.2.2
  obtain ⟨w0, found0, run0⟩ := rw_path_word_enumeration_complete wire.path0 forward query.vertexCount (by omega)
  obtain ⟨w1, found1, run1⟩ := rw_path_word_enumeration_complete wire.path1 forward query.vertexCount (by omega)
  obtain ⟨w2, found2, run2⟩ := rw_path_word_enumeration_complete wire.path2 forward query.vertexCount (by omega)
  have cap : (wire.v0 ++ (wire.v1 ++ wire.v2)).Nodup := by simpa [List.append_assoc] using wire.capacity
  unfold rwJointLocal
  refine List.mem_map.mpr ⟨⟨⟨wire.v0, w0, wire.c0⟩, ⟨wire.v1, w1, wire.c1⟩, ⟨wire.v2, w2, wire.c2⟩⟩, ?_, ?_⟩
  · unfold rwLocalWordTriples
    exact List.mem_flatMap.mpr ⟨_, found0, List.mem_flatMap.mpr ⟨_, found1,
      List.mem_filterMap.mpr ⟨_, found2, by simp [List.append_assoc, cap]⟩⟩⟩
  · simp only [rwRunTriple, run0, run1, run2]

deriving instance DecidableEq for RegularWireArc

structure RWGraphBridge where
  cut : Nat
  lane0 : RegularWireArc
  lane1 : RegularWireArc
  lane2 : RegularWireArc

def rwGraphLeft (query : RegularWireQuery) (bridge : RWGraphBridge) : RegularWireQuery :=
  { query with
    target0 := bridge.lane0.wire.origin, target1 := bridge.lane1.wire.origin, target2 := bridge.lane2.wire.origin
    edges := rwLeftEdges query.edges bridge.cut }

def rwGraphRight (query : RegularWireQuery) (bridge : RWGraphBridge) : RegularWireQuery :=
  { query with
    source0 := bridge.lane0.wire.destination, source1 := bridge.lane1.wire.destination, source2 := bridge.lane2.wire.destination
    edges := rwRightEdges query.edges bridge.cut }

def rwBridgeChecks (query : RegularWireQuery) (bridge : RWGraphBridge) : Bool :=
  let crosses (arc : RegularWireArc) := decide (arc.wire.origin ≤ bridge.cut ∧ bridge.cut < arc.wire.destination)
  let laneCheck lane expected :=
    decide (expected ∈ query.edges ∧ mwOwns lane expected.wire = true) &&
    query.edges.all fun arc => !(mwOwns lane arc.wire && crosses arc) || decide (arc = expected)
  decide (query.source0 ≤ bridge.cut ∧ query.source1 ≤ bridge.cut ∧ query.source2 ≤ bridge.cut ∧
    bridge.cut < query.target0 ∧ bridge.cut < query.target1 ∧ bridge.cut < query.target2 ∧
    bridge.lane0.wire.origin < query.vertexCount ∧ bridge.lane1.wire.origin < query.vertexCount ∧
    bridge.lane2.wire.origin < query.vertexCount) &&
    laneCheck 0 bridge.lane0 && laneCheck 1 bridge.lane1 && laneCheck 2 bridge.lane2

def rwGraphShapeCheck (query : RegularWireQuery) : Bool :=
  query.edges.all (fun arc => decide (arc.wire.origin < arc.wire.destination)) &&
    decide (query.target0 < query.vertexCount ∧ query.target1 < query.vertexCount ∧ query.target2 < query.vertexCount)

def rwGraphDfaCheck (dfa : RegularWireDFA) : Bool :=
  decide (dfa.initial < 3) && dfa.transitions.all fun row => row.all fun value => decide (value < 3)

private theorem rw_graph_shape_sound (query : RegularWireQuery) (checked : rwGraphShapeCheck query = true) :
    RWGoodShape query := by
  simp only [rwGraphShapeCheck, Bool.and_eq_true, decide_eq_true_eq] at checked
  exact ⟨fun arc found => of_decide_eq_true (List.all_eq_true.mp checked.1 arc found), checked.2⟩

private theorem rw_graph_dfa_bounded (dfa : RegularWireDFA) (checked : rwGraphDfaCheck dfa = true) :
    ∀ row ∈ dfa.transitions, ∀ value ∈ row, value < 3 := by
  simp only [rwGraphDfaCheck, Bool.and_eq_true] at checked
  intro row existsRow value existsValue
  exact of_decide_eq_true (List.all_eq_true.mp (List.all_eq_true.mp checked.2 row existsRow) value existsValue)

private theorem rw_graph_initial_bounded (dfa : RegularWireDFA) (checked : rwGraphDfaCheck dfa = true) :
    dfa.initial < 3 :=
  by
  simp only [rwGraphDfaCheck, Bool.and_eq_true, decide_eq_true_eq] at checked
  exact checked.1

private theorem rw_bridge_unique (edges : List RegularWireArc) (cut lane : Nat) (expected : RegularWireArc)
    (checked : (edges.all fun arc => !(mwOwns lane arc.wire &&
      decide (arc.wire.origin ≤ cut ∧ cut < arc.wire.destination)) || decide (arc = expected)) = true) :
    ∀ arc, arc ∈ edges → mwOwns lane arc.wire = true →
      arc.wire.origin ≤ cut ∧ cut < arc.wire.destination → arc = expected := by
  intro arc listed owns crossing
  have row := List.all_eq_true.mp checked arc listed
  simpa [owns, crossing] using row

def rwGraphPlanCheck (query : RegularWireQuery) : List RWGraphBridge → Bool
  | [] => true
  | bridge :: rest => rwBridgeChecks query bridge && rwGraphPlanCheck (rwGraphRight query bridge) rest

def rwGraphBridgeMove (query : RegularWireQuery) (bridge : RWGraphBridge) (triple : RWLocalTriple) :
    RWGraphPhase × Int :=
  (rwPackPhase
    (rwNext query.alphabet query.dfa0 triple.lane0.finalState bridge.lane0.symbol)
    (rwNext query.alphabet query.dfa1 triple.lane1.finalState bridge.lane1.symbol)
    (rwNext query.alphabet query.dfa2 triple.lane2.finalState bridge.lane2.symbol),
    rwJointCost triple + bridge.lane0.wire.cost + bridge.lane1.wire.cost + bridge.lane2.wire.cost)

def rwGraphEndFromTriples (query : RegularWireQuery) (triples : List RWLocalTriple) : List (RWGraphPhase × Int) :=
  triples.filterMap fun triple =>
    if triple.lane0.finalState ∈ query.dfa0.accepting ∧ triple.lane1.finalState ∈ query.dfa1.accepting ∧
      triple.lane2.finalState ∈ query.dfa2.accepting then some (rwPackPhase 0 0 0, rwJointCost triple) else none

def rwGraphEnd (query : RegularWireQuery) (state : RWGraphPhase) : List (RWGraphPhase × Int) :=
  rwGraphEndFromTriples query (rwJointLocal query state)

def rwGraphStages (query : RegularWireQuery) : List RWGraphBridge → List (RWGraphPhase → List (RWGraphPhase × Int))
  | [] => [rwGraphEnd query]
  | bridge :: rest =>
    (fun state => (rwJointLocal (rwGraphLeft query bridge) state).map (rwGraphBridgeMove query bridge)) ::
      rwGraphStages (rwGraphRight query bridge) rest

def rwGraphDone (_ : RWGraphPhase) : Option Int := some 0

private theorem rw_bellman_check_cons (moves : RWGraphPhase → List (RWGraphPhase × Int))
    (rest : List (RWGraphPhase → List (RWGraphPhase × Int)))
    (layer next : RWGraphPhase → Option Int) (tail : List (RWGraphPhase → Option Int))
    (row : (List.finRange 27).all (fun state => decide (layer state = rwCostRow (moves state) next)) = true)
    (later : rwBellmanCheck rwGraphDone rest (next :: tail) = true) :
    rwBellmanCheck rwGraphDone (moves :: rest) (layer :: next :: tail) = true := by
  simp only [rwBellmanCheck, Bool.and_eq_true]
  exact ⟨row, later⟩

private theorem rw_graph_capacity_parts (l0 l1 l2 r0 r1 r2 : List Nat)
    (capacity : ((l0 ++ r0) ++ (l1 ++ r1) ++ (l2 ++ r2)).Nodup) :
    (l0 ++ l1 ++ l2).Nodup ∧ (r0 ++ r1 ++ r2).Nodup := by
  have keepLeft (xs ys : List Nat) : List.Sublist xs (xs ++ ys) := List.sublist_append_left xs ys
  have keepRight (xs ys : List Nat) : List.Sublist ys (xs ++ ys) := List.sublist_append_right xs ys
  exact ⟨((keepLeft l0 r0).append (keepLeft l1 r1) |>.append (keepLeft l2 r2)).nodup capacity,
    ((keepRight l0 r0).append (keepRight l1 r1) |>.append (keepRight l2 r2)).nodup capacity⟩

theorem rw_graph_stages_cover (query : RegularWireQuery) (bridges : List RWGraphBridge)
    (shape : RWGoodShape query) (plan : rwGraphPlanCheck query bridges = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (state : RWGraphPhase) (wire : RWGraphWire query state) (accepts : rwWirePasses wire) :
    RWAcceptedSuffix rwGraphDone (rwGraphStages query bridges) state (rwWireCost wire) := by
  induction bridges generalizing query state with
  | nil =>
    change RWAcceptedSuffix rwGraphDone [rwGraphEnd query] state (rwWireCost wire)
    have member : (rwPackPhase 0 0 0, rwWireCost wire) ∈ rwGraphEnd query state := by
      unfold rwGraphEnd rwGraphEndFromTriples
      exact List.mem_filterMap.mpr ⟨_, rw_joint_local_covers shape wire,
        by simpa [rwJointCost, rwWireCost, rwWirePasses] using accepts⟩
    simpa using (RWAcceptedSuffix.step member (RWAcceptedSuffix.stop (finish := rwGraphDone) (state := rwPackPhase 0 0 0) (cost := 0) rfl))
  | cons bridge rest ih =>
    simp only [rwGraphPlanCheck, Bool.and_eq_true] at plan
    have checked := plan.1
    have following := plan.2
    simp only [rwBridgeChecks, Bool.and_eq_true, decide_eq_true_eq] at checked
    obtain ⟨⟨⟨terminal, ⟨_, check0⟩⟩, ⟨_, check1⟩⟩, ⟨_, check2⟩⟩ := checked
    obtain ⟨s0, s1, s2, t0, t1, t2, n0, n1, n2⟩ := terminal
    obtain ⟨l0, r0, before0, after0, p0, left0, right0, vertices0, cost0⟩ :=
      rw_split_at_mandatory_bridge wire.path0 bridge.cut s0 t0 bridge.lane0 (rw_bridge_unique _ _ _ _ check0) shape.1
    obtain ⟨l1, r1, before1, after1, p1, left1, right1, vertices1, cost1⟩ :=
      rw_split_at_mandatory_bridge wire.path1 bridge.cut s1 t1 bridge.lane1 (rw_bridge_unique _ _ _ _ check1) shape.1
    obtain ⟨l2, r2, before2, after2, p2, left2, right2, vertices2, cost2⟩ :=
      rw_split_at_mandatory_bridge wire.path2 bridge.cut s2 t2 bridge.lane2 (rw_bridge_unique _ _ _ _ check2) shape.1
    have caps := rw_graph_capacity_parts l0 l1 l2 r0 r1 r2 (by simpa only [vertices0, vertices1, vertices2] using wire.capacity)
    let localWire : RWGraphWire (rwGraphLeft query bridge) state :=
      ⟨l0, l1, l2, before0, before1, before2, p0, p1, p2, left0, left1, left2, caps.1⟩
    let triple : RWLocalTriple := ⟨⟨l0, p0, before0⟩, ⟨l1, p1, before1⟩, ⟨l2, p2, before2⟩⟩
    let move := rwGraphBridgeMove query bridge triple
    have localShape : RWGoodShape (rwGraphLeft query bridge) :=
      ⟨fun arc found => shape.1 arc (List.mem_filter.mp found).1, n0, n1, n2⟩
    have first : move ∈ ((rwJointLocal (rwGraphLeft query bridge) state).map (rwGraphBridgeMove query bridge)) :=
      List.mem_map.mpr ⟨triple, rw_joint_local_covers localShape localWire, rfl⟩
    have steps := rw_unpack_phase _ _ _
      (rw_next_phase_bounded query.alphabet query.dfa0 (rw_graph_dfa_bounded _ dfa0) p0 bridge.lane0.symbol)
      (rw_next_phase_bounded query.alphabet query.dfa1 (rw_graph_dfa_bounded _ dfa1) p1 bridge.lane1.symbol)
      (rw_next_phase_bounded query.alphabet query.dfa2 (rw_graph_dfa_bounded _ dfa2) p2 bridge.lane2.symbol)
    have step0 : rwPhase0 move.1 = rwNext query.alphabet query.dfa0 p0 bridge.lane0.symbol := steps.1
    have step1 : rwPhase1 move.1 = rwNext query.alphabet query.dfa1 p1 bridge.lane1.symbol := steps.2.1
    have step2 : rwPhase2 move.1 = rwNext query.alphabet query.dfa2 p2 bridge.lane2.symbol := steps.2.2
    let laterWire : RWGraphWire (rwGraphRight query bridge) move.1 :=
      ⟨r0, r1, r2, after0, after1, after2, wire.end0, wire.end1, wire.end2,
        by simpa only [rwGraphRight, step0] using right0,
        by simpa only [rwGraphRight, step1] using right1,
        by simpa only [rwGraphRight, step2] using right2, caps.2⟩
    have laterShape : RWGoodShape (rwGraphRight query bridge) :=
      ⟨fun arc found => shape.1 arc (List.mem_filter.mp found).1, shape.2⟩
    have later := ih (rwGraphRight query bridge) laterShape following dfa0 dfa1 dfa2 move.1 laterWire accepts
    have result := RWAcceptedSuffix.step (state := state) (next := move.1) (charge := move.2)
      (moves := fun pos => (rwJointLocal (rwGraphLeft query bridge) pos).map (rwGraphBridgeMove query bridge))
      (by simpa only [Prod.eta] using first) later
    have total : rwWireCost wire = move.2 + rwWireCost laterWire := by
      simp only [move, rwGraphBridgeMove, rwJointCost, triple, rwWireCost, laterWire]
      omega
    simpa only [rwGraphStages, total] using result

def rwGraphInitial (query : RegularWireQuery) : RWGraphPhase :=
  rwPackPhase query.dfa0.initial query.dfa1.initial query.dfa2.initial

theorem rw_graph_bellman_lower (query : RegularWireQuery) (bridges : List RWGraphBridge)
    (shape : rwGraphShapeCheck query = true) (plan : rwGraphPlanCheck query bridges = true)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true)
    (layer : RWGraphPhase → Option Int) (later : List (RWGraphPhase → Option Int))
    (checked : rwBellmanCheck rwGraphDone (rwGraphStages query bridges) (layer :: later) = true)
    (bound : Int) (root : layer (rwGraphInitial query) = some bound) : RWLowerBound query bound := by
  intro v0 v1 v2 c0 c1 c2 h0 h1 h2 capacity
  obtain ⟨e0, accept0, path0⟩ := h0
  obtain ⟨e1, accept1, path1⟩ := h1
  obtain ⟨finalTwo, acceptsTwo, routeTwo⟩ := h2
  obtain ⟨initial0, initial1, initial2⟩ := rw_unpack_phase _ _ _
    (rw_graph_initial_bounded _ dfa0) (rw_graph_initial_bounded _ dfa1) (rw_graph_initial_bounded _ dfa2)
  let wire : RWGraphWire query (rwGraphInitial query) :=
    ⟨v0, v1, v2, c0, c1, c2, e0, e1, finalTwo,
      by simpa only [rwGraphInitial, initial0] using path0,
      by simpa only [rwGraphInitial, initial1] using path1,
      by simpa only [rwGraphInitial, initial2] using routeTwo, capacity⟩
  have covered := rw_graph_stages_cover query bridges (rw_graph_shape_sound query shape) plan dfa0 dfa1 dfa2
    (rwGraphInitial query) wire ⟨accept0, accept1, acceptsTwo⟩
  have floor := rw_checked_bellman_value rwGraphDone (rwGraphStages query bridges) layer later checked (rwGraphInitial query)
  have reaches := (rw_min_suffix_exact rwGraphDone (rwGraphStages query bridges) (rwGraphInitial query) (rwWireCost wire)).2
    ⟨_, covered, Int.le_refl _⟩
  rw [← floor, root] at reaches
  obtain ⟨value, equal, capped⟩ := reaches
  cases equal
  exact capped
