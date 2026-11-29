def mwCrossingArc (cut : Nat) : List Nat → Option (Nat × Nat)
  | u :: v :: rest =>
    if u ≤ cut ∧ cut < v then some (u, v) else mwCrossingArc cut (v :: rest)
  | _ => none

def mwCutChoices (edges : List MaskedWireArc) (label cut : Nat) : List (Nat × Nat) :=
  (edges.filter fun arc => mwOwns label arc && decide (arc.origin ≤ cut ∧ cut < arc.destination)).map
    fun arc => (arc.origin, arc.destination)

def mwForwardCheck (query : MaskedWireQuery) : Bool :=
  query.edges.all fun arc => decide (arc.origin < arc.destination)

theorem mw_forward_check_sound (query : MaskedWireQuery) (checked : mwForwardCheck query = true)
    (arc : MaskedWireArc) (listed : arc ∈ query.edges) : arc.origin < arc.destination :=
  of_decide_eq_true (List.all_eq_true.mp checked arc listed)

private theorem mw_path_starts {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost) :
    ∃ tail, vertices = source :: tail := by
  cases route with
  | stop _ => exact ⟨[], rfl⟩
  | advance _ _ _ _ _ _ tail _ _ _ => exact ⟨tail, rfl⟩

private theorem mw_crossing_exists {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (left : source ≤ cut) (right : cut < target) :
    ∃ pivot, pivot ∈ mwCutChoices edges label cut ∧ mwCrossingArc cut vertices = some pivot := by
  induction route with
  | stop vertex => omega
  | advance u v target fee suffix mask tail allowed owned remaining prior =>
    obtain ⟨rest, starts⟩ := mw_path_starts remaining
    subst tail
    by_cases crossing : u ≤ cut ∧ cut < v
    · refine ⟨(u, v), ?_, by simp [mwCrossingArc, crossing]⟩
      unfold mwCutChoices
      exact List.mem_map.mpr ⟨⟨u, v, fee, mask⟩, List.mem_filter.mpr ⟨allowed, by simp [owned, crossing]⟩, rfl⟩
    · have nextLeft : v ≤ cut := by omega
      obtain ⟨chosen, member, found⟩ := prior nextLeft right
      exact ⟨chosen, member, by simp [mwCrossingArc, crossing, found]⟩

private theorem mw_path_potential_after {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (earlier : Nat) (above : earlier < source) (potential charge : Nat → Int)
    (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination)
    (bounded : ∀ arc, arc ∈ edges → mwOwns label arc = true → earlier < arc.origin →
      potential arc.destination ≤ potential arc.origin + arc.cost + charge arc.destination) :
    potential target ≤ potential source + cost + (vertices.map charge).sum - charge source := by
  induction route with
  | stop vertex => simp
  | advance u v target fee suffix mask tail allowed owned remaining previous =>
    have rise := forward ⟨u, v, fee, mask⟩ allowed
    have hop := bounded ⟨u, v, fee, mask⟩ allowed owned above
    have tailBound := previous (Nat.lt_trans above rise)
    simp only [List.map_cons, List.sum_cons]
    change potential v ≤ potential u + fee + charge v at hop
    omega

private theorem mw_cut_path_potential {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (cut : Nat) (pivot : Nat × Nat) (selected : mwCrossingArc cut vertices = some pivot)
    (potential charge : Nat → Int)
    (forward : ∀ arc, arc ∈ edges → arc.origin < arc.destination)
    (bounded : ∀ arc, arc ∈ edges → mwOwns label arc = true →
      (¬ (arc.origin ≤ cut ∧ cut < arc.destination) ∨ (arc.origin, arc.destination) = pivot) →
      potential arc.destination ≤ potential arc.origin + arc.cost + charge arc.destination) :
    potential target ≤ potential source + cost + (vertices.map charge).sum - charge source := by
  induction route with
  | stop vertex => simp [mwCrossingArc] at selected
  | advance u v target fee suffix mask tail allowed owned remaining prior =>
    obtain ⟨rest, starts⟩ := mw_path_starts remaining
    subst tail
    by_cases crossing : u ≤ cut ∧ cut < v
    · have same : (u, v) = pivot := by
        simpa [mwCrossingArc, crossing] using selected
      have hop := bounded ⟨u, v, fee, mask⟩ allowed owned (Or.inr same)
      have tailBound := mw_path_potential_after remaining cut crossing.2 potential charge forward
        (fun arc listed owns above => bounded arc listed owns (Or.inl (by omega)))
      simp only [List.map_cons, List.sum_cons] at tailBound ⊢
      change potential v ≤ potential u + fee + charge v at hop
      omega
    · have hop := bounded ⟨u, v, fee, mask⟩ allowed owned (Or.inl crossing)
      have next : mwCrossingArc cut (v :: rest) = some pivot := by
        simpa [mwCrossingArc, crossing] using selected
      have tailBound := prior next
      simp only [List.map_cons, List.sum_cons] at tailBound ⊢
      change potential v ≤ potential u + fee + charge v at hop
      omega

def mwCutEdgeCheck (query : MaskedWireQuery) (cut : Nat) (pivot : Nat × Nat) (fees : List (Nat × Int))
    (potential : Nat → Int) : Bool :=
  query.edges.all fun arc => !mwOwns 0 arc ||
    (decide (arc.origin ≤ cut ∧ cut < arc.destination) && !((arc.origin, arc.destination) == pivot)) ||
    decide (potential arc.destination ≤ potential arc.origin + arc.cost + mwPrice fees arc.destination)

theorem mw_cut_edge_check_sound (query : MaskedWireQuery) (cut : Nat) (pivot : Nat × Nat)
    (fees : List (Nat × Int)) (potential : Nat → Int)
    (checked : mwCutEdgeCheck query cut pivot fees potential = true)
    (arc : MaskedWireArc) (listed : arc ∈ query.edges) (owned : mwOwns 0 arc = true)
    (kept : ¬ (arc.origin ≤ cut ∧ cut < arc.destination) ∨ (arc.origin, arc.destination) = pivot) :
    potential arc.destination ≤ potential arc.origin + arc.cost + mwPrice fees arc.destination := by
  unfold mwCutEdgeCheck at checked
  have check := List.all_eq_true.mp checked arc listed
  cases kept with
  | inl other => simpa [owned, decide_eq_false other] using check
  | inr selected =>
    have same : ((arc.origin, arc.destination) == pivot) = true := by simpa using selected
    simpa [owned, same] using check

def MWCutCase (query : MaskedWireQuery) (cut : Nat) (pivot : Nat × Nat) (claim : Int) : Prop :=
  ∃ (fees : List (Nat × Int)) (d0 d1 d2 : Nat → Int),
    (∀ price, price ∈ fees → 0 ≤ price.2) ∧
    d0 query.source0 = 0 ∧ d1 query.source1 = 0 ∧ d2 query.source2 = 0 ∧
    (∀ arc, arc ∈ query.edges → mwOwns 0 arc = true →
      (¬ (arc.origin ≤ cut ∧ cut < arc.destination) ∨ (arc.origin, arc.destination) = pivot) →
      d0 arc.destination ≤ d0 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    (∀ arc, arc ∈ query.edges → mwOwns 1 arc = true →
      d1 arc.destination ≤ d1 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    (∀ arc, arc ∈ query.edges → mwOwns 2 arc = true →
      d2 arc.destination ≤ d2 arc.origin + arc.cost + mwPrice fees arc.destination) ∧
    claim ≤ d0 query.target0 + d1 query.target1 + d2 query.target2 - (fees.map Prod.snd).sum

theorem mw_cut_split_lower (query : MaskedWireQuery) (cut : Nat) (claim : Int)
    (forward : ∀ arc, arc ∈ query.edges → arc.origin < arc.destination)
    (left : query.source0 ≤ cut) (right : cut < query.target0)
    (cover : ∀ pivot, pivot ∈ mwCutChoices query.edges 0 cut → MWCutCase query cut pivot claim)
    (v0 v1 v2 : List Nat) (c0 c1 c2 : Int)
    (route0 : MaskedWirePath query.edges 0 query.source0 query.target0 v0 c0)
    (route1 : MaskedWirePath query.edges 1 query.source1 query.target1 v1 c1)
    (route2 : MaskedWirePath query.edges 2 query.source2 query.target2 v2 c2)
    (disjoint : (v0 ++ v1 ++ v2).Nodup) :
    claim ≤ c0 + c1 + c2 := by
  obtain ⟨pivot, member, used⟩ := mw_crossing_exists route0 cut left right
  obtain ⟨fees, d0, d1, d2, nonnegative, zero0, zero1, zero2, edge0, edge1, edge2, bound⟩ :=
    cover pivot member
  let charge := mwPrice fees
  have bound0 := mw_cut_path_potential route0 cut pivot used d0 charge forward edge0
  have bound1 := mw_path_potential route1 d1 charge edge1
  have bound2 := mw_path_potential route2 d2 charge edge2
  have paid := mw_prices_once fees (v0 ++ v1 ++ v2) nonnegative disjoint
  change ((v0 ++ v1 ++ v2).map charge).sum ≤ (fees.map Prod.snd).sum at paid
  simp only [List.map_append, List.sum_append] at paid
  have source0 : 0 ≤ charge query.source0 := mw_price_nonnegative fees nonnegative _
  have source1 : 0 ≤ charge query.source1 := mw_price_nonnegative fees nonnegative _
  have source2 : 0 ≤ charge query.source2 := mw_price_nonnegative fees nonnegative _
  omega
