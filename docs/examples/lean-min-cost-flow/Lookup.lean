def bflowLookedUpFloor (lookup : Nat → Int) (arc : BFlowArc) : Int :=
  let reduced := arc.cost + lookup arc.source - lookup arc.target
  reduced * (if reduced < 0 then arc.upper else arc.lower)

theorem bflow_lookup_floor (prices : BFlowPrices) (lookup : Nat → Int) (arcs : List BFlowArc) (count : Nat)
    (agrees : ∀ v < count, bflowPrice prices v = lookup v)
    (inside : ∀ arc ∈ arcs, arc.source < count ∧ arc.target < count) :
    (arcs.map (bflowArcFloor prices)).sum = (arcs.map (bflowLookedUpFloor lookup)).sum := by
  apply congrArg List.sum
  apply List.map_congr_left
  intro arc found
  obtain ⟨source, target⟩ := inside arc found
  simp only [bflowArcFloor, bflowReduced, bflowLookedUpFloor, agrees _ source, agrees _ target]
