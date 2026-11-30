namespace TruthHarness.Coloring

open TruthHarness.Rup

def vertexRows {vertices : Nat} (colors : Nat) (part : List (Fin vertices)) : Formula :=
  part.map (vertexClause colors)

def edgeRows {vertices : Nat} (colors : Nat) (part : List (Edge vertices)) : Formula :=
  part.flatMap fun edge => (List.finRange colors).map (edgeClause edge)

private theorem vertexRows_flatten {vertices : Nat} (colors : Nat)
    (parts : List (List (Fin vertices))) :
    (parts.map (vertexRows colors)).flatten = vertexRows colors parts.flatten := by
  induction parts with
  | nil => rfl
  | cons first rest ih =>
    simp [vertexRows, List.map_append] at ih ⊢
    rw [ih]

private theorem edgeRows_flatten {vertices : Nat} (colors : Nat)
    (parts : List (List (Edge vertices))) :
    (parts.map (edgeRows colors)).flatten = edgeRows colors parts.flatten := by
  induction parts with
  | nil => rfl
  | cons first rest ih =>
    simp [edgeRows, List.flatMap_append] at ih ⊢
    rw [ih]

theorem blocks_encode {vertices : Nat} (colors : Nat)
    (vertexParts : List (List (Fin vertices))) (edgeParts : List (List (Edge vertices)))
    (covers : vertexParts.flatten = List.finRange vertices) :
    (vertexParts.map (vertexRows colors)).flatten ++ (edgeParts.map (edgeRows colors)).flatten =
      encoding edgeParts.flatten colors := by
  rw [vertexRows_flatten, edgeRows_flatten, covers]
  rfl

end TruthHarness.Coloring
