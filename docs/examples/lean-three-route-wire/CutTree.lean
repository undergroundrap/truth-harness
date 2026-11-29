abbrev MaskedCrossing := Nat × Nat
abbrev MaskedCutDecision := Nat × MaskedCrossing

def mwRoutePairs : List Nat → List MaskedCrossing
  | u :: v :: rest => (u, v) :: mwRoutePairs (v :: rest)
  | _ => []

abbrev mwCrosses (cut : Nat) (arc : MaskedCrossing) : Prop :=
  arc.1 ≤ cut ∧ cut < arc.2

def mwPermitted (choices : List MaskedCutDecision) (arc : MaskedCrossing) : Prop :=
  ∀ choice, choice ∈ choices → mwCrosses choice.1 arc → arc = choice.2

private theorem mw_no_crossing_after {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (alreadyAcross : cut < source)
    (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination) :
    ∀ arc, arc ∈ mwRoutePairs vertices → ¬ mwCrosses cut arc := by
  induction route with
  | stop vertex =>
    intro arc listed
    simp [mwRoutePairs] at listed
  | advance u v target fee suffix mask tail ownedArc owns remaining prior =>
    obtain ⟨rest, starts⟩ := mw_path_starts remaining
    subst tail
    intro arc listed
    change arc ∈ (u, v) :: mwRoutePairs (v :: rest) at listed
    cases List.mem_cons.mp listed with
    | inl first =>
      subst arc
      intro crossing
      have bad : u ≤ cut := crossing.1
      omega
    | inr later =>
      have rise := forward ⟨u, v, fee, mask⟩ ownedArc
      exact prior (Nat.lt_trans alreadyAcross rise) arc later

private theorem mw_selected_crossing_unique {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (pivot : MaskedCrossing) (selected : mwCrossingArc cut vertices = some pivot)
    (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination) :
    ∀ arc, arc ∈ mwRoutePairs vertices → mwCrosses cut arc → arc = pivot := by
  induction route with
  | stop vertex =>
    simp [mwCrossingArc] at selected
  | advance u v target fee suffix mask tail ownedArc owns remaining prior =>
    obtain ⟨rest, starts⟩ := mw_path_starts remaining
    subst tail
    intro arc listed crossing
    change arc ∈ (u, v) :: mwRoutePairs (v :: rest) at listed
    cases List.mem_cons.mp listed with
    | inl first =>
      subst arc
      have crosses : u ≤ cut ∧ cut < v := crossing
      simpa [mwCrossingArc, crosses] using selected
    | inr later =>
      by_cases firstCrosses : u ≤ cut ∧ cut < v
      · exact False.elim ((mw_no_crossing_after remaining cut firstCrosses.2 forward arc later) crossing)
      · have selectedLater : mwCrossingArc cut (v :: rest) = some pivot := by
          simpa [mwCrossingArc, firstCrosses] using selected
        exact prior selectedLater arc later crossing

private theorem mw_guarded_path_potential {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (choices : List MaskedCutDecision) (eligible : ∀ arc, arc ∈ mwRoutePairs vertices → mwPermitted choices arc)
    (potential charge : Nat → Int)
    (bounded : ∀ arc, arc ∈ edges → mwOwns label arc = true → mwPermitted choices (arc.origin, arc.destination) →
      potential arc.destination ≤ potential arc.origin + arc.cost + charge arc.destination) :
    potential target ≤ potential source + cost + (vertices.map charge).sum - charge source := by
  induction route with
  | stop vertex => simp
  | advance u v target fee suffix mask tail ownedArc owns remaining prior =>
    obtain ⟨rest, starts⟩ := mw_path_starts remaining
    subst tail
    have first : mwPermitted choices (u, v) := eligible (u, v) (by simp [mwRoutePairs])
    have hop := bounded ⟨u, v, fee, mask⟩ ownedArc owns first
    have tailBound := prior (fun arc member => eligible arc (List.mem_cons_of_mem _ member))
    simp only [List.map_cons, List.sum_cons] at tailBound ⊢
    change potential v ≤ potential u + fee + charge v at hop
    omega

def mwChoiceCheck (arc : MaskedCrossing) (choice : MaskedCutDecision) : Bool :=
  !decide (mwCrosses choice.1 arc) || (arc == choice.2)

def mwTreeEdgeCheck (query : MaskedWireQuery) (choices : List MaskedCutDecision) (fees : List (Nat × Int))
    (potential : Nat → Int) : Bool :=
  query.edges.all fun arc => !mwOwns 0 arc ||
    !(choices.all (mwChoiceCheck (arc.origin, arc.destination))) ||
      decide (potential arc.destination ≤ potential arc.origin + arc.cost + mwPrice fees arc.destination)

theorem mw_tree_edge_check_sound (query : MaskedWireQuery) (choices : List MaskedCutDecision)
    (fees : List (Nat × Int)) (potential : Nat → Int)
    (checked : mwTreeEdgeCheck query choices fees potential = true)
    (arc : MaskedWireArc) (listed : arc ∈ query.edges) (owned : mwOwns 0 arc = true)
    (permitted : mwPermitted choices (arc.origin, arc.destination)) :
    potential arc.destination ≤ potential arc.origin + arc.cost + mwPrice fees arc.destination := by
  have guards : choices.all (mwChoiceCheck (arc.origin, arc.destination)) = true := by
    apply List.all_eq_true.mpr
    intro choice member
    by_cases crossing : mwCrosses choice.1 (arc.origin, arc.destination)
    · have same := permitted choice member crossing
      simp [mwChoiceCheck, same]
    · simp [mwChoiceCheck, crossing]
  unfold mwTreeEdgeCheck at checked
  have test := List.all_eq_true.mp checked arc listed
  simpa [owned, guards] using test

def MWPriceUnder (query : MaskedWireQuery) (choices : List MaskedCutDecision) (claim : Int) : Prop :=
  ∃ (fees : List (Nat × Int)) (d0 d1 d2 : Nat → Int),
    (∀ price, price ∈ fees → 0 ≤ price.2) ∧
    d0 query.source0 = 0 ∧ d1 query.source1 = 0 ∧ d2 query.source2 = 0 ∧
    (∀ arc, arc ∈ query.edges → mwOwns 0 arc = true →
      mwPermitted choices (arc.origin, arc.destination) →
      d0 arc.destination ≤ d0 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    (∀ arc, arc ∈ query.edges → mwOwns 1 arc = true →
      d1 arc.destination ≤ d1 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    (∀ arc, arc ∈ query.edges → mwOwns 2 arc = true →
      d2 arc.destination ≤ d2 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    claim ≤ d0 query.target0 + d1 query.target1 + d2 query.target2 - (fees.map Prod.snd).sum

inductive MWCutTree (query : MaskedWireQuery) (claim : Int) : List MaskedCutDecision → Prop where
  | priced {choices : List MaskedCutDecision} :
      MWPriceUnder query choices claim → MWCutTree query claim choices
  | split {choices : List MaskedCutDecision} (cut : Nat)
      (left : query.source0 ≤ cut) (right : cut < query.target0)
      (cover : ∀ pivot, pivot ∈ mwCutChoices query.edges 0 cut →
        MWCutTree query claim ((cut, pivot) :: choices)) :
      MWCutTree query claim choices

theorem mw_cut_tree_lower (query : MaskedWireQuery) (claim : Int) {choices : List MaskedCutDecision}
    (tree : MWCutTree query claim choices)
    (forward : ∀ arc, arc ∈ query.edges → arc.origin < arc.destination)
    (v0 v1 v2 : List Nat) (c0 c1 c2 : Int)
    (route0 : MaskedWirePath query.edges 0 query.source0 query.target0 v0 c0)
    (route1 : MaskedWirePath query.edges 1 query.source1 query.target1 v1 c1)
    (route2 : MaskedWirePath query.edges 2 query.source2 query.target2 v2 c2)
    (disjoint : (v0 ++ v1 ++ v2).Nodup)
    (agrees : ∀ choice, choice ∈ choices → mwCrossingArc choice.1 v0 = some choice.2) :
    claim ≤ c0 + c1 + c2 := by
  induction tree with
  | priced priced =>
    obtain ⟨fees, d0, d1, d2, nonnegative, zero0, zero1, zero2, edge0, edge1, edge2, bound⟩ := priced
    let charge := mwPrice fees
    have allowed : ∀ arc, arc ∈ mwRoutePairs v0 → mwPermitted _ arc := fun arc listed choice member crosses =>
      mw_selected_crossing_unique route0 choice.1 choice.2 (agrees choice member) forward arc listed crosses
    have bound0 := mw_guarded_path_potential route0 _ allowed d0 charge edge0
    have bound1 := mw_path_potential route1 d1 charge edge1
    have bound2 := mw_path_potential route2 d2 charge edge2
    have paid := mw_prices_once fees (v0 ++ v1 ++ v2) nonnegative disjoint
    change ((v0 ++ v1 ++ v2).map charge).sum ≤ (fees.map Prod.snd).sum at paid
    simp only [List.map_append, List.sum_append] at paid
    have source0 : 0 ≤ charge query.source0 := mw_price_nonnegative fees nonnegative _
    have source1 : 0 ≤ charge query.source1 := mw_price_nonnegative fees nonnegative _
    have source2 : 0 ≤ charge query.source2 := mw_price_nonnegative fees nonnegative _
    omega
  | split cut left right _ prior =>
    obtain ⟨pivot, member, selected⟩ := mw_crossing_exists route0 cut left right
    apply prior pivot member
    intro choice contained
    cases List.mem_cons.mp contained with
    | inl head =>
      subst choice
      exact selected
    | inr tail => exact agrees choice tail
