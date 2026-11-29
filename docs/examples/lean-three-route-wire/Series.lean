def mwLeftEdges (edges : List MaskedWireArc) (cut : Nat) :=
  edges.filter fun arc => decide (arc.destination ≤ cut)

def mwRightEdges (edges : List MaskedWireArc) (cut : Nat) :=
  edges.filter fun arc => decide (cut < arc.origin)

def mwBridgeArcs (query : MaskedWireQuery) (label cut : Nat) :=
  query.edges.filter fun arc => mwOwns label arc && decide (arc.origin ≤ cut ∧ cut < arc.destination)

private theorem mw_bridge_unique (query : MaskedWireQuery) (label cut : Nat) (bridge : MaskedWireArc)
    (checked : mwBridgeArcs query label cut = [bridge]) (arc : MaskedWireArc) (listed : arc ∈ query.edges)
    (owned : mwOwns label arc = true) (crosses : arc.origin ≤ cut ∧ cut < arc.destination) : arc = bridge := by
  have member : arc ∈ mwBridgeArcs query label cut := by
    simp [mwBridgeArcs, listed, owned, crosses]
  simpa [checked] using member

private theorem mw_path_in_right {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (path : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (startRight : cut < source) (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination) :
    MaskedWirePath (mwRightEdges edges cut) label source target vertices cost := by
  induction path with
  | stop v => exact .stop v
  | advance u v target fee suffix mask tail listed owned rest ih =>
    have member : ⟨u, v, fee, mask⟩ ∈ mwRightEdges edges cut := by simp [mwRightEdges, listed, startRight]
    exact .advance u v target fee suffix mask tail member owned (ih (Nat.lt_trans startRight (forward _ listed)))

private theorem mw_wire_split {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (path : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (startLeft : source ≤ cut) (targetRight : cut < target) (bridge : MaskedWireArc)
    (unique : ∀ arc, arc ∈ edges → mwOwns label arc = true → arc.origin ≤ cut ∧ cut < arc.destination → arc = bridge)
    (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination) :
    ∃ left right leftCost rightCost,
      MaskedWirePath (mwLeftEdges edges cut) label source bridge.origin left leftCost ∧
      MaskedWirePath (mwRightEdges edges cut) label bridge.destination target right rightCost ∧
      vertices = left ++ right ∧ cost = leftCost + bridge.cost + rightCost := by
  induction path with
  | stop v => omega
  | advance u v target fee suffix mask tail listed owned rest ih =>
    by_cases before : v ≤ cut
    · obtain ⟨left, right, a, b, routeLeft, routeRight, pieces, value⟩ := ih before targetRight
      have member : ⟨u, v, fee, mask⟩ ∈ mwLeftEdges edges cut := by simp [mwLeftEdges, listed, before]
      exact ⟨u :: left, right, fee + a, b, .advance u v bridge.origin fee a mask left member owned routeLeft,
        routeRight, by simp [pieces], by omega⟩
    · have crossing : cut < v := Nat.lt_of_not_ge before
      have same : ⟨u, v, fee, mask⟩ = bridge := unique _ listed owned ⟨startLeft, crossing⟩
      subst bridge
      exact ⟨[u], tail, 0, suffix, .stop u, mw_path_in_right rest cut crossing forward, rfl, by simp⟩

def mwSeriesLeft (query : MaskedWireQuery) (cut : Nat) (b0 b1 b2 : MaskedWireArc) : MaskedWireQuery :=
  { query with
    target0 := b0.origin
    target1 := b1.origin
    target2 := b2.origin
    edges := mwLeftEdges query.edges cut }

def mwSeriesRight (query : MaskedWireQuery) (cut : Nat) (b0 b1 b2 : MaskedWireArc) : MaskedWireQuery :=
  { query with
    source0 := b0.destination
    source1 := b1.destination
    source2 := b2.destination
    edges := mwRightEdges query.edges cut }

def MWLowerBound (query : MaskedWireQuery) (bound : Int) : Prop :=
  ∀ v0 v1 v2 c0 c1 c2,
    MaskedWirePath query.edges 0 query.source0 query.target0 v0 c0 →
    MaskedWirePath query.edges 1 query.source1 query.target1 v1 c1 →
    MaskedWirePath query.edges 2 query.source2 query.target2 v2 c2 →
    (v0 ++ v1 ++ v2).Nodup → bound ≤ c0 + c1 + c2

theorem mw_series_lower (query : MaskedWireQuery) (cut : Nat) (b0 b1 b2 : MaskedWireArc) (left right : Int)
    (forward : ∀ arc, arc ∈ query.edges → arc.origin < arc.destination)
    (span0 : query.source0 ≤ cut ∧ cut < query.target0)
    (span1 : query.source1 ≤ cut ∧ cut < query.target1)
    (span2 : query.source2 ≤ cut ∧ cut < query.target2)
    (bridge0 : mwBridgeArcs query 0 cut = [b0])
    (bridge1 : mwBridgeArcs query 1 cut = [b1])
    (bridge2 : mwBridgeArcs query 2 cut = [b2])
    (lowerLeft : MWLowerBound (mwSeriesLeft query cut b0 b1 b2) left)
    (lowerRight : MWLowerBound (mwSeriesRight query cut b0 b1 b2) right) :
    MWLowerBound query (left + (b0.cost + b1.cost + b2.cost) + right) := by
  intro v0 v1 v2 c0 c1 c2 route0 route1 route2 distinct
  obtain ⟨l0, r0, a0, d0, pathL0, pathR0, split0, cost0⟩ :=
    mw_wire_split route0 cut span0.1 span0.2 b0 (mw_bridge_unique query 0 cut b0 bridge0) forward
  obtain ⟨l1, r1, a1, d1, pathL1, pathR1, split1, cost1⟩ :=
    mw_wire_split route1 cut span1.1 span1.2 b1 (mw_bridge_unique query 1 cut b1 bridge1) forward
  obtain ⟨l2, r2, a2, d2, pathL2, pathR2, split2, cost2⟩ :=
    mw_wire_split route2 cut span2.1 span2.2 b2 (mw_bridge_unique query 2 cut b2 bridge2) forward
  rw [split0, split1, split2] at distinct
  have keepLeft (xs ys : List Nat) : List.Sublist xs (xs ++ ys) := List.sublist_append_left xs ys
  have keepRight (xs ys : List Nat) : List.Sublist ys (xs ++ ys) := List.sublist_append_right xs ys
  have leftDistinct := ((keepLeft l0 r0).append (keepLeft l1 r1) |>.append (keepLeft l2 r2)).nodup distinct
  have rightDistinct := ((keepRight l0 r0).append (keepRight l1 r1) |>.append (keepRight l2 r2)).nodup distinct
  have lo := lowerLeft l0 l1 l2 a0 a1 a2 pathL0 pathL1 pathL2 leftDistinct
  have hi := lowerRight r0 r1 r2 d0 d1 d2 pathR0 pathR1 pathR2 rightDistinct
  change left + (b0.cost + b1.cost + b2.cost) + right ≤ c0 + c1 + c2
  omega
