def BFlowFixedLoop (arc : BFlowArc) : Prop := arc.source = arc.target ∧ arc.lower = arc.upper

def bflowFixedRows (arcs : List BFlowArc) : BFlow := arcs.map fun arc => (arc, arc.lower)

def bflowFixedCost (arcs : List BFlowArc) : Int := (arcs.map fun arc => arc.cost * arc.lower).sum

private theorem bflow_net_append (first rest : BFlow) (v : Nat) :
    bflowNet (first ++ rest) v = bflowNet first v + bflowNet rest v := by
  simp [bflowNet, List.sum_append]

private theorem bflow_cost_append (first rest : BFlow) :
    bflowCost (first ++ rest) = bflowCost first + bflowCost rest := by
  simp [bflowCost, List.sum_append]

private theorem bflow_fixed_net_zero (rows : BFlow) (loops : ∀ row ∈ rows, BFlowFixedLoop row.1) (v : Nat) :
    bflowNet rows v = 0 := by
  induction rows with
  | nil => rfl
  | cons row rest ih =>
    have self := (loops row List.mem_cons_self).1
    have zero := ih (fun entry found => loops entry (List.mem_cons_of_mem _ found))
    have incident : bflowIncident row v = 0 := by
      unfold bflowIncident
      rw [self, Int.sub_self]
    change bflowIncident row v + bflowNet rest v = 0
    simp [incident, zero]

private theorem bflow_fixed_rows_arcs (arcs : List BFlowArc) : (bflowFixedRows arcs).map Prod.fst = arcs := by
  simp [bflowFixedRows, List.map_map, Function.comp_def]

private theorem bflow_fixed_rows_locks (arcs : List BFlowArc) (loops : ∀ arc ∈ arcs, BFlowFixedLoop arc) :
    ∀ row ∈ bflowFixedRows arcs, BFlowFixedLoop row.1 := by
  intro row found
  obtain ⟨arc, present, rfl⟩ := List.mem_map.mp found
  exact loops arc present

private theorem bflow_fixed_rows_bounds (arcs : List BFlowArc) (loops : ∀ arc ∈ arcs, BFlowFixedLoop arc) :
    ∀ row ∈ bflowFixedRows arcs, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper := by
  intro row found
  obtain ⟨arc, present, rfl⟩ := List.mem_map.mp found
  have same := (loops arc present).2
  exact ⟨Int.le_refl _, by simpa only [← same] using Int.le_refl arc.lower⟩

private theorem bflow_fixed_rows_cost (arcs : List BFlowArc) : bflowCost (bflowFixedRows arcs) = bflowFixedCost arcs := by
  simp only [bflowFixedRows, bflowCost, bflowFixedCost, List.map_map, Function.comp_def]

theorem bflow_append_fixed_loops_optimum (arcs loops : List BFlowArc) (vertices : List Nat) (balance : Nat → Int)
    (fixed : ∀ arc ∈ loops, BFlowFixedLoop arc) (value : Int)
    (best : (∃ flow, BFlowFeasible arcs vertices balance flow ∧ bflowCost flow = value) ∧
      (∀ flow, BFlowFeasible arcs vertices balance flow → value ≤ bflowCost flow)) :
    (∃ flow, BFlowFeasible (arcs ++ loops) vertices balance flow ∧ bflowCost flow = value + bflowFixedCost loops) ∧
      (∀ flow, BFlowFeasible (arcs ++ loops) vertices balance flow → value + bflowFixedCost loops ≤ bflowCost flow) := by
  obtain ⟨⟨winner, ⟨aligned, within, conserved⟩, attaining⟩, lower⟩ := best
  let added := bflowFixedRows loops
  refine ⟨⟨winner ++ added, ⟨?_, ?_, ?_⟩, ?_⟩, ?_⟩
  · rw [List.map_append, aligned, bflow_fixed_rows_arcs]
  · intro row found
    rcases List.mem_append.mp found with old | new
    · exact within row old
    · exact bflow_fixed_rows_bounds loops fixed row new
  · intro v found
    rw [bflow_net_append, bflow_fixed_net_zero added (bflow_fixed_rows_locks loops fixed),
      Int.add_zero, conserved v found]
  · rw [bflow_cost_append, attaining, bflow_fixed_rows_cost]
  · intro flow feasible
    obtain ⟨typed, bounds, conservation⟩ := feasible
    let first := flow.take arcs.length
    let rest := flow.drop arcs.length
    have joined : first ++ rest = flow := List.take_append_drop _ _
    have arcFirst : first.map Prod.fst = arcs := by
      rw [show first = flow.take arcs.length from rfl, List.map_take, typed]
      simp
    have arcRest : rest.map Prod.fst = loops := by
      rw [show rest = flow.drop arcs.length from rfl, List.map_drop, typed]
      simp
    have withinFirst : ∀ row ∈ first, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper := by
      intro row member
      apply bounds row
      rw [← joined]
      exact List.mem_append_left _ member
    have withinRest : ∀ row ∈ rest, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper := by
      intro row member
      apply bounds row
      rw [← joined]
      exact List.mem_append_right _ member
    have locks : ∀ row ∈ rest, BFlowFixedLoop row.1 := by
      intro row member
      apply fixed row.1
      rw [← arcRest]
      exact List.mem_map_of_mem member
    have netFirst : ∀ v ∈ vertices, bflowNet first v = balance v := by
      intro v member
      have original := conservation v member
      rw [← joined, bflow_net_append, bflow_fixed_net_zero rest locks, Int.add_zero] at original
      exact original
    have costRest : bflowCost rest = bflowFixedCost loops := by
      rw [← arcRest]
      unfold bflowCost bflowFixedCost
      rw [List.map_map]
      apply congrArg List.sum
      apply List.map_congr_left
      intro row found
      have lock := (locks row found).2
      have fits := withinRest row found
      have value_eq : row.2 = row.1.lower := by omega
      simp [value_eq]
    rw [← joined, bflow_cost_append, costRest]
    exact Int.add_le_add_right (lower first ⟨arcFirst, withinFirst, netFirst⟩) _
