def rwCrossingEdges (edges : List RegularWireArc) (lane cut : Nat) : List RegularWireArc :=
  edges.filter fun arc => mwOwns lane arc.wire && decide (arc.wire.origin ≤ cut ∧ cut < arc.wire.destination)

theorem rw_split_at_owned_crossing {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (cut : Nat) (startsBefore : source ≤ cut) (endsAfter : cut < target)
    (forward : ∀ arc, arc ∈ edges → arc.wire.origin < arc.wire.destination) :
    ∃ bridge, bridge ∈ rwCrossingEdges edges lane cut ∧
      ∃ left right leftCost rightCost entry,
        RegularWirePath (rwLeftEdges edges cut) alphabet dfa lane source start bridge.wire.origin entry left leftCost ∧
        RegularWirePath (rwRightEdges edges cut) alphabet dfa lane bridge.wire.destination
          (rwNext alphabet dfa entry bridge.symbol) target finish right rightCost ∧
        vertices = left ++ right ∧ cost = leftCost + bridge.wire.cost + rightCost := by
  induction route with
  | stop vertex state => omega
  | advance u v target initial finish symbol fee suffix mask tail listed owns valid rest ih =>
    by_cases before : v ≤ cut
    · obtain ⟨bridge, crossing, left, right, base, next, entry, routeLeft, routeRight, pieces, value⟩ :=
        ih before endsAfter
      have member : ⟨⟨u, v, fee, mask⟩, symbol⟩ ∈ rwLeftEdges edges cut := by
        simp [rwLeftEdges, listed, before]
      exact ⟨bridge, crossing, u :: left, right, fee + base, next, entry,
        .advance u v bridge.wire.origin initial entry symbol fee base mask left member owns valid routeLeft,
        routeRight, by simp [pieces], by omega⟩
    · have far : cut < v := Nat.lt_of_not_ge before
      have crossing : ⟨⟨u, v, fee, mask⟩, symbol⟩ ∈ rwCrossingEdges edges lane cut := by
        simp [rwCrossingEdges, listed, owns, startsBefore, far]
      exact ⟨⟨⟨u, v, fee, mask⟩, symbol⟩, crossing, [u], tail, 0, suffix, initial, .stop u initial,
        rw_project_right rest cut far forward, rfl, by simp⟩

private theorem rw_path_source_mem {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane s p t q : Nat} {vertices : List Nat} {cost : Int}
    (path : RegularWirePath edges alphabet dfa lane s p t q vertices cost) : s ∈ vertices := by
  cases path <;> simp

private theorem rw_path_target_mem {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane s p t q : Nat} {vertices : List Nat} {cost : Int}
    (path : RegularWirePath edges alphabet dfa lane s p t q vertices cost) : t ∈ vertices := by
  induction path with
  | stop => simp
  | advance _ _ _ _ _ _ _ _ _ _ _ _ _ _ ih => exact List.mem_cons_of_mem _ ih

private theorem rw_nodup_append_different {a b : Nat} {left right : List Nat}
    (capacity : (left ++ right).Nodup) (inLeft : a ∈ left) (inRight : b ∈ right) : a ≠ b := by
  induction left with
  | nil => simp at inLeft
  | cons head tail ih =>
    simp only [List.cons_append, List.nodup_cons] at capacity
    rcases List.mem_cons.mp inLeft with first | later
    · subst a
      intro same
      subst b
      exact capacity.1 (List.mem_append.mpr (Or.inr inRight))
    · exact ih capacity.2 later

def RWDistinctThree (a b c : Nat) : Prop := a ≠ b ∧ a ≠ c ∧ b ≠ c

private theorem rw_distinct_across_paths {a b c : Nat} {l0 l1 l2 : List Nat}
    (capacity : (l0 ++ l1 ++ l2).Nodup) (p0 : a ∈ l0) (p1 : b ∈ l1) (p2 : c ∈ l2) :
    RWDistinctThree a b c := by
  have grouped : (l0 ++ (l1 ++ l2)).Nodup := by simpa [List.append_assoc] using capacity
  refine ⟨rw_nodup_append_different grouped p0 (List.mem_append.mpr (Or.inl p1)),
    rw_nodup_append_different grouped p0 (List.mem_append.mpr (Or.inr p2)), ?_⟩
  exact rw_nodup_append_different ((List.sublist_append_right l0 (l1 ++ l2)).nodup grouped) p1 p2

def RWDistinctCrossingPorts (bridge : RWGraphBridge) : Prop :=
  RWDistinctThree bridge.lane0.wire.origin bridge.lane1.wire.origin bridge.lane2.wire.origin ∧
  RWDistinctThree bridge.lane0.wire.destination bridge.lane1.wire.destination bridge.lane2.wire.destination

def rwCrossingFee (bridge : RWGraphBridge) : Int :=
  bridge.lane0.wire.cost + bridge.lane1.wire.cost + bridge.lane2.wire.cost

def rwBranchState {query bridge phase} (wire : RWGraphWire (rwGraphLeft query bridge) phase) : RWGraphPhase :=
  rwPackPhase (rwNext query.alphabet query.dfa0 wire.end0 bridge.lane0.symbol)
    (rwNext query.alphabet query.dfa1 wire.end1 bridge.lane1.symbol)
    (rwNext query.alphabet query.dfa2 wire.end2 bridge.lane2.symbol)

theorem rw_branched_separator_covers (query : RegularWireQuery) (cut : Nat) (phase : RWGraphPhase)
    (wire : RWGraphWire query phase)
    (starts : query.source0 ≤ cut ∧ query.source1 ≤ cut ∧ query.source2 ≤ cut)
    (ends : cut < query.target0 ∧ cut < query.target1 ∧ cut < query.target2)
    (shape : RWGoodShape query)
    (dfa0 : rwGraphDfaCheck query.dfa0 = true) (dfa1 : rwGraphDfaCheck query.dfa1 = true)
    (dfa2 : rwGraphDfaCheck query.dfa2 = true) :
    ∃ bridge : RWGraphBridge, bridge.cut = cut ∧
      bridge.lane0 ∈ rwCrossingEdges query.edges 0 cut ∧
      bridge.lane1 ∈ rwCrossingEdges query.edges 1 cut ∧
      bridge.lane2 ∈ rwCrossingEdges query.edges 2 cut ∧ RWDistinctCrossingPorts bridge ∧
      ∃ (left : RWGraphWire (rwGraphLeft query bridge) phase)
        (right : RWGraphWire (rwGraphRight query bridge) (rwBranchState left)),
        rwWireCost wire = rwWireCost left + rwCrossingFee bridge + rwWireCost right ∧
        (rwWirePasses wire → rwWirePasses right) := by
  obtain ⟨b0, br0, l0, r0, c0, d0, p0, left0, right0, vs0, cost0⟩ :=
    rw_split_at_owned_crossing wire.path0 cut starts.1 ends.1 shape.1
  obtain ⟨b1, br1, l1, r1, c1, d1, p1, left1, right1, vs1, cost1⟩ :=
    rw_split_at_owned_crossing wire.path1 cut starts.2.1 ends.2.1 shape.1
  obtain ⟨b2, br2, l2, r2, c2, d2, p2, left2, right2, vs2, cost2⟩ :=
    rw_split_at_owned_crossing wire.path2 cut starts.2.2 ends.2.2 shape.1
  let chosen : RWGraphBridge := ⟨cut, b0, b1, b2⟩
  have caps := rw_graph_capacity_parts l0 l1 l2 r0 r1 r2
    (by simpa only [vs0, vs1, vs2] using wire.capacity)
  let left : RWGraphWire (rwGraphLeft query chosen) phase :=
    ⟨l0, l1, l2, c0, c1, c2, p0, p1, p2, left0, left1, left2, caps.1⟩
  have steps := rw_unpack_phase _ _ _
    (rw_next_phase_bounded query.alphabet query.dfa0 (rw_graph_dfa_bounded _ dfa0) p0 b0.symbol)
    (rw_next_phase_bounded query.alphabet query.dfa1 (rw_graph_dfa_bounded _ dfa1) p1 b1.symbol)
    (rw_next_phase_bounded query.alphabet query.dfa2 (rw_graph_dfa_bounded _ dfa2) p2 b2.symbol)
  have step0 : rwPhase0 (rwBranchState left) = rwNext query.alphabet query.dfa0 p0 b0.symbol := steps.1
  have step1 : rwPhase1 (rwBranchState left) = rwNext query.alphabet query.dfa1 p1 b1.symbol := steps.2.1
  have step2 : rwPhase2 (rwBranchState left) = rwNext query.alphabet query.dfa2 p2 b2.symbol := steps.2.2
  let right : RWGraphWire (rwGraphRight query chosen) (rwBranchState left) :=
    ⟨r0, r1, r2, d0, d1, d2, wire.end0, wire.end1, wire.end2,
      by simpa only [rwGraphRight, chosen, step0] using right0,
      by simpa only [rwGraphRight, chosen, step1] using right1,
      by simpa only [rwGraphRight, chosen, step2] using right2, caps.2⟩
  have distinct : RWDistinctCrossingPorts chosen :=
    ⟨rw_distinct_across_paths caps.1 (rw_path_target_mem left0) (rw_path_target_mem left1) (rw_path_target_mem left2),
     rw_distinct_across_paths caps.2 (rw_path_source_mem right0) (rw_path_source_mem right1) (rw_path_source_mem right2)⟩
  refine ⟨chosen, rfl, br0, br1, br2, distinct, left, right, ?_, fun accepted => accepted⟩
  simp only [rwWireCost, rwCrossingFee, chosen, left, right]
  omega


/- Erasing a lane's language keeps every feasible original physical route.
The zero-state transition works independently of the alphabet length. -/
def rwUnitDfa : RegularWireDFA := ⟨0, [0], [[0]]⟩

private theorem rw_unit_next (alphabet : List String) (symbol : String) :
    rwNext alphabet rwUnitDfa 0 symbol = 0 := by
  change ([0][alphabet.idxOf symbol]?).getD 0 = 0
  cases alphabet.idxOf symbol <;> simp

private theorem rw_erase_lane_language {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source first target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source first target finish vertices cost) :
    RegularWirePath edges alphabet rwUnitDfa lane source 0 target 0 vertices cost := by
  induction route with
  | stop vertex state => exact .stop vertex 0
  | advance u v t p q symbol fee suffix mask tail listed owns valid rest ih =>
    exact .advance u v t 0 0 symbol fee suffix mask tail listed owns (by decide)
      (by simpa only [rw_unit_next] using ih)

def rwForgetLastTwoLanguages (query : RegularWireQuery) : RegularWireQuery :=
  { query with dfa1 := rwUnitDfa, dfa2 := rwUnitDfa }

theorem rw_relaxed_languages_lower (query : RegularWireQuery) (cost : Int)
    (bound : RWLowerBound (rwForgetLastTwoLanguages query) cost) : RWLowerBound query cost := by
  intro v0 v1 v2 c0 c1 c2 route0 route1 route2 capacity
  obtain ⟨_, _, path1⟩ := route1
  obtain ⟨_, _, path2⟩ := route2
  exact bound v0 v1 v2 c0 c1 c2 route0
    ⟨0, by simp [rwForgetLastTwoLanguages, rwUnitDfa], rw_erase_lane_language path1⟩
    ⟨0, by simp [rwForgetLastTwoLanguages, rwUnitDfa], rw_erase_lane_language path2⟩ capacity
