namespace TruthHarness.Coloring

structure PackedEdge (vertices : Nat) where
  ends : Edge vertices
  enabled : Nat

abbrev PackedColors (vertices : Nat) := Fin vertices → Fin 4 → Nat

def packedCoverage {vertices : Nat} (cases : Nat) (colors : PackedColors vertices) (v : Fin vertices) : Bool :=
  let active := 2 ^ cases - 1
  decide ((colors v 0 ||| colors v 1 ||| colors v 2 ||| colors v 3) &&& active = active)

def packedEdgeCheck {vertices : Nat} (colors : PackedColors vertices) (edge : PackedEdge vertices) : Bool :=
  (List.finRange 4).all fun c =>
    decide (edge.enabled &&& colors edge.ends.1 c &&& colors edge.ends.2 c = 0)

def edgesInCase {vertices : Nat} (edges : List (PackedEdge vertices)) (caseId : Nat) : List (Edge vertices) :=
  edges.filterMap fun edge => if edge.enabled.testBit caseId then some edge.ends else none

def colorInCase {vertices : Nat} (colors : PackedColors vertices) (caseId : Nat) (v : Fin vertices) : Fin 4 :=
  if (colors v 0).testBit caseId then 0
  else if (colors v 1).testBit caseId then 1
  else if (colors v 2).testBit caseId then 2
  else 3

theorem chosen_color_has_bit {vertices cases : Nat} {colors : PackedColors vertices} {v : Fin vertices}
    (covered : packedCoverage cases colors v = true) (caseId : Fin cases) :
    (colors v (colorInCase colors caseId.val v)).testBit caseId.val = true := by
  unfold packedCoverage at covered
  have bit := congrArg (fun word : Nat => word.testBit caseId.val) (of_decide_eq_true covered)
  simp only [Nat.testBit_and, Nat.testBit_or, Nat.testBit_two_pow_sub_one, caseId.isLt,
    decide_true, Bool.and_true] at bit
  unfold colorInCase
  split
  · assumption
  · split
    · assumption
    · split
      · assumption
      · simp_all

theorem packed_coloring_sound {vertices cases : Nat} {colors : PackedColors vertices}
    {edges : List (PackedEdge vertices)}
    (covered : ∀ v, packedCoverage cases colors v = true)
    (proper : ∀ edge ∈ edges, packedEdgeCheck colors edge = true) (caseId : Fin cases) :
    Colorable (edgesInCase edges caseId.val) 4 := by
  refine ⟨colorInCase colors caseId.val, ?_⟩
  intro endpoint member same
  obtain ⟨edge, inEdges, found⟩ := List.mem_filterMap.mp member
  split at found
  next active =>
    have ends : edge.ends = endpoint := Option.some.inj found
    subst endpoint
    let color := colorInCase colors caseId.val edge.ends.1
    have first := chosen_color_has_bit (covered edge.ends.1) caseId
    have second := chosen_color_has_bit (covered edge.ends.2) caseId
    have right : (colors edge.ends.2 color).testBit caseId.val = true := by
      simpa [color, same] using second
    have checked := List.all_eq_true.mp (proper edge inEdges) color (List.mem_finRange color)
    have impossible := congrArg (fun word : Nat => word.testBit caseId.val) (of_decide_eq_true checked)
    simp [Nat.testBit_and, active, first, right, color] at impossible
  next => contradiction

theorem packedCoverage_mem {vertices cases : Nat} {colors : PackedColors vertices} {part : List (Fin vertices)}
    (checked : part.all (packedCoverage cases colors) = true) {v : Fin vertices} (inPart : v ∈ part) :
    packedCoverage cases colors v = true := List.all_eq_true.mp checked v inPart

theorem packedEdge_mem {vertices : Nat} {colors : PackedColors vertices} {part : List (PackedEdge vertices)}
    (checked : part.all (packedEdgeCheck colors) = true) {edge : PackedEdge vertices} (inPart : edge ∈ part) :
    packedEdgeCheck colors edge = true := List.all_eq_true.mp checked edge inPart

end TruthHarness.Coloring
