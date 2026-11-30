namespace TruthHarness.Coloring

structure EditCase where
  removed : Nat
  newNeighbors : Nat

def packSchedule : List Bool → Nat
  | [] => 0
  | flag :: flags => (packSchedule flags <<< 1) ||| flag.toNat

theorem testBit_packSchedule (flags : List Bool) (i : Nat) :
    (packSchedule flags).testBit i = flags[i]?.getD false := by
  induction flags generalizing i with
  | nil => simp [packSchedule]
  | cons flag flags ih =>
    cases i with
    | zero => cases flag <;> simp [packSchedule]
    | succ n => simp [packSchedule, Nat.testBit_bool_toNat, ih]

def keeps {vertices : Nat} (cases : List EditCase) (v : Fin vertices) : Nat :=
  packSchedule (cases.map fun edit => !(edit.removed.testBit v.val))

def newNeighbor {vertices : Nat} (cases : List EditCase) (v : Fin vertices) : Nat :=
  packSchedule (cases.map fun edit => edit.newNeighbors.testBit v.val)

theorem testBit_keeps {vertices : Nat} (cases : List EditCase) (v : Fin vertices)
    (i : Fin cases.length) :
    (keeps cases v).testBit i.val = !(cases[i.val].removed.testBit v.val) := by
  simp [keeps, testBit_packSchedule]

theorem testBit_newNeighbor {vertices : Nat} (cases : List EditCase) (v : Fin vertices)
    (i : Fin cases.length) :
    (newNeighbor cases v).testBit i.val = cases[i.val].newNeighbors.testBit v.val := by
  simp [newNeighbor, testBit_packSchedule]

def editedEdge {vertices : Nat} (inserted : Fin vertices) (edit : EditCase)
    (edge : Edge vertices) : Bool :=
  !(edit.removed.testBit edge.1.val) &&
    if edge.2 = inserted then edit.newNeighbors.testBit edge.1.val
    else !(edit.removed.testBit edge.2.val)

def edgeSchedule {vertices : Nat} (inserted : Fin vertices) (retained adjacent : Fin vertices → Nat)
    (edge : Edge vertices) : Nat :=
  retained edge.1 &&& if edge.2 = inserted then adjacent edge.1 else retained edge.2

def editGraph {vertices : Nat} (candidates : List (Edge vertices)) (inserted : Fin vertices)
    (edit : EditCase) : List (Edge vertices) :=
  candidates.filter (editedEdge inserted edit)

def insertionCandidates {vertices : Nat} (inserted : Fin vertices) : List (Edge vertices) :=
  ((List.finRange vertices).filter (· != inserted)).map (·, inserted)

def checkedSchedule {vertices : Nat} (inserted : Fin vertices) (retained adjacent : Fin vertices → Nat)
    (edge : PackedEdge vertices) : Bool :=
  decide (edge.enabled = edgeSchedule inserted retained adjacent edge.ends)

def checkedVertexSchedule {vertices : Nat} (cases : List EditCase)
    (retained adjacent : Fin vertices → Nat) (v : Fin vertices) : Bool :=
  decide (retained v = keeps cases v) && decide (adjacent v = newNeighbor cases v)

theorem testBit_edgeSchedule {vertices : Nat} (inserted : Fin vertices)
    (cases : List EditCase) (edge : Edge vertices) (i : Fin cases.length) :
    (edgeSchedule inserted (keeps cases) (newNeighbor cases) edge).testBit i.val =
      editedEdge inserted cases[i.val] edge := by
  simp only [edgeSchedule, editedEdge, Nat.testBit_and, testBit_keeps]
  split
  · simp only [testBit_newNeighbor]
  · simp only [testBit_keeps]

theorem exact_edit_graph {vertices : Nat} (inserted : Fin vertices)
    (candidates : List (Edge vertices)) (cases : List EditCase)
    (packed : List (PackedEdge vertices)) (retained adjacent : Fin vertices → Nat)
    (ends : packed.map PackedEdge.ends = candidates)
    (kept : ∀ v, retained v = keeps cases v)
    (neighbors : ∀ v, adjacent v = newNeighbor cases v)
    (flags : ∀ edge ∈ packed, edge.enabled = edgeSchedule inserted retained adjacent edge.ends)
    (i : Fin cases.length) :
    edgesInCase packed i.val = editGraph candidates inserted cases[i.val] := by
  have retainedEq : retained = keeps cases := funext kept
  have adjacentEq : adjacent = newNeighbor cases := funext neighbors
  subst retained
  subst adjacent
  subst candidates
  induction packed with
  | nil => rfl
  | cons edge tail ih =>
    have onEdge := flags edge (List.mem_cons_self)
    have onTail : ∀ e ∈ tail,
        e.enabled = edgeSchedule inserted (keeps cases) (newNeighbor cases) e.ends :=
      fun e h => flags e (List.mem_cons_of_mem edge h)
    simp only [edgesInCase, editGraph, List.map_cons, List.filterMap_cons, List.filter_cons]
    rw [onEdge, testBit_edgeSchedule]
    have same := ih onTail
    simp only [edgesInCase, editGraph] at same
    rw [same]
    cases editedEdge inserted cases[i.val] edge.ends <;> simp

end TruthHarness.Coloring
