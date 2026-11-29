def bflowFreeArc (arc : BFlowArc) : BFlowArc :=
  { arc with cost := 0 }

def bflowFreeRow (row : BFlowArc × Int) : BFlowArc × Int :=
  (bflowFreeArc row.1, row.2)

private theorem bflow_free_within (flow : BFlow)
    (within : ∀ row ∈ flow, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper) :
    ∀ row ∈ flow.map bflowFreeRow, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper := by
  intro row present
  obtain ⟨original, available, rfl⟩ := List.mem_map.mp present
  exact within original available

private theorem bflow_free_net (flow : BFlow) (vertex : Nat) :
    bflowNet (flow.map bflowFreeRow) vertex = bflowNet flow vertex := by
  simp only [bflowNet, List.map_map, Function.comp_def, bflowIncident, bflowFreeRow, bflowFreeArc]
  <;> rfl

private theorem bflow_free_cost (flow : BFlow) : bflowCost (flow.map bflowFreeRow) = 0 := by
  induction flow with
  | nil => rfl
  | cons row rest ih =>
    change 0 * row.2 + bflowCost (rest.map bflowFreeRow) = 0
    simp [ih]

theorem bflow_infeasible_from_floor (arcs : List BFlowArc) (vertices : List Nat) (balance : Nat → Int)
    (prices : BFlowPrices) (priceScope : ∀ row ∈ prices, row.1 ∈ vertices)
    (strict : 0 < bflowFloor (arcs.map bflowFreeArc) balance prices) :
    ¬ ∃ flow, BFlowFeasible arcs vertices balance flow := by
  intro existsFlow
  obtain ⟨flow, identified, within, conserved⟩ := existsFlow
  let free := flow.map bflowFreeRow
  have freeArcs : free.map Prod.fst = arcs.map bflowFreeArc := by
    rw [← identified]
    simp only [free, List.map_map, Function.comp_def, bflowFreeRow]
  have freeFeasible : BFlowFeasible (arcs.map bflowFreeArc) vertices balance free :=
    ⟨freeArcs, bflow_free_within flow within,
      fun v member => (bflow_free_net flow v).trans (conserved v member)⟩
  have bound := bflow_certified_floor (arcs.map bflowFreeArc) vertices balance prices priceScope free freeFeasible
  have zero : bflowCost free = 0 := bflow_free_cost flow
  omega
