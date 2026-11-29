def bflowAdjust (net : Array Int) (vertex : Nat) (amount : Int) : Array Int :=
  net.setIfInBounds vertex (net[vertex]?.getD 0 + amount)

def bflowAccumulate (net : Array Int) (row : BFlowArc × Int) : Array Int :=
  bflowAdjust (bflowAdjust net row.1.source row.2) row.1.target (-row.2)

private theorem bflow_adjust_size (net : Array Int) (v : Nat) (amount : Int) :
    (bflowAdjust net v amount).size = net.size := by
  simp [bflowAdjust]

private theorem bflow_adjust_get (net : Array Int) (vertex index : Nat) (amount : Int) (inside : index < net.size) :
    (bflowAdjust net vertex amount)[index]?.getD 0 =
      net[index]?.getD 0 + (if vertex = index then amount else 0) := by
  unfold bflowAdjust
  rw [Array.getElem?_setIfInBounds]
  by_cases same : vertex = index
  · subst vertex
    simp [inside]
  · simp [same]

private theorem bflow_accumulate_size (net : Array Int) (row : BFlowArc × Int) :
    (bflowAccumulate net row).size = net.size := by
  simp [bflowAccumulate, bflow_adjust_size]

private theorem bflow_accumulate_get (net : Array Int) (row : BFlowArc × Int) (index : Nat) (inside : index < net.size) :
    (bflowAccumulate net row)[index]?.getD 0 = net[index]?.getD 0 + bflowIncident row index := by
  have middle : index < (bflowAdjust net row.1.source row.2).size := by
    rwa [bflow_adjust_size]
  unfold bflowAccumulate
  rw [bflow_adjust_get _ _ _ _ middle, bflow_adjust_get _ _ _ _ inside]
  unfold bflowIncident
  by_cases src : row.1.source = index <;> by_cases dst : row.1.target = index <;> simp [src, dst] <;> omega

private theorem bflow_fold_get (flow : BFlow) (net : Array Int) (index : Nat) (inside : index < net.size) :
    (flow.foldl bflowAccumulate net)[index]?.getD 0 = net[index]?.getD 0 + bflowNet flow index := by
  induction flow generalizing net with
  | nil => simp [bflowNet]
  | cons row rest ih =>
    have next : index < (bflowAccumulate net row).size := by
      rwa [bflow_accumulate_size]
    rw [List.foldl_cons, ih _ next, bflow_accumulate_get _ _ _ inside]
    simp only [bflowNet, List.map_cons, List.sum_cons, Int.add_assoc]

theorem bflow_net_vector_sound (flow : BFlow) (vertices : List Nat) (balances : Array Int) (count : Nat)
    (scope : ∀ index ∈ vertices, index < count)
    (checked : flow.foldl bflowAccumulate (Array.replicate count 0) = balances) :
    ∀ index ∈ vertices, bflowNet flow index = balances[index]?.getD 0 := by
  intro index present
  have inside := scope index present
  have inArray : index < (Array.replicate count (0 : Int)).size := by
    simpa using inside
  have relation := bflow_fold_get flow (Array.replicate count 0) index inArray
  rw [checked, Array.getElem?_replicate, ite_eq_left inside] at relation
  simpa using relation.symm
