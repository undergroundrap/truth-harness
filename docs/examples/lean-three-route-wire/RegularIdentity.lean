theorem rw_route_vertex_interval {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (forward : ∀ edge ∈ edges, edge.wire.origin < edge.wire.destination) :
    ∀ v ∈ vertices, source ≤ v ∧ v ≤ target := by
  induction route with
  | stop vertex state => simp
  | advance u v target start finish symbol fee suffix mask tail listed owns valid rest ih =>
    intro vertex present
    have rise := forward _ listed
    change u < v at rise
    rcases List.mem_cons.mp present with first | later
    · subst vertex
      exact ⟨Nat.le_refl _, Nat.le_trans (Nat.le_of_lt rise) (rw_path_forward_length rest forward).1⟩
    · have pair := ih vertex later
      exact ⟨Nat.le_trans (Nat.le_of_lt rise) pair.1, pair.2⟩

theorem rw_threshold_fragments (cut : Nat) (left right : List Nat)
    (small : ∀ vertex ∈ left, vertex ≤ cut) (large : ∀ vertex ∈ right, cut < vertex) :
    (left ++ right).filter (fun v => decide (v ≤ cut)) = left ∧
    (left ++ right).filter (fun v => decide (cut < v)) = right := by
  have selectLeft : left.filter (fun v => decide (v ≤ cut)) = left :=
    List.filter_eq_self.mpr (fun v found => decide_eq_true (small v found))
  have discardRight : right.filter (fun v => decide (v ≤ cut)) = [] :=
    List.filter_eq_nil_iff.mpr (fun v found kept => Nat.not_le_of_gt (large v found) (of_decide_eq_true kept))
  have discardLeft : left.filter (fun v => decide (cut < v)) = [] :=
    List.filter_eq_nil_iff.mpr (fun v found kept => Nat.not_lt_of_ge (small v found) (of_decide_eq_true kept))
  have selectRight : right.filter (fun v => decide (cut < v)) = right :=
    List.filter_eq_self.mpr (fun v found => decide_eq_true (large v found))
  simp [List.filter_append, selectLeft, discardRight, discardLeft, selectRight]

theorem rw_threshold_split_unique (cut : Nat) (vertices left right left' right' : List Nat)
    (split : vertices = left ++ right) (split' : vertices = left' ++ right')
    (small : ∀ vertex ∈ left, vertex ≤ cut) (large : ∀ vertex ∈ right, cut < vertex)
    (small' : ∀ vertex ∈ left', vertex ≤ cut) (large' : ∀ vertex ∈ right', cut < vertex) :
    left = left' ∧ right = right' := by
  obtain ⟨first, second⟩ := rw_threshold_fragments cut left right small large
  obtain ⟨first', second'⟩ := rw_threshold_fragments cut left' right' small' large'
  rw [← split] at first second
  rw [← split'] at first' second'
  exact ⟨first.symm.trans first', second.symm.trans second'⟩

private theorem rw_boolean_nodup {α : Type} [BEq α] [LawfulBEq α] (items : List α)
    (checked : rwNoDup items = true) : items.Nodup := by
  induction items with
  | nil => simp
  | cons head tail ih =>
    simp only [rwNoDup, Bool.and_eq_true] at checked
    refine List.nodup_cons.mpr ⟨?_, ih checked.2⟩
    intro member
    have absent : head ∉ tail := by simpa using checked.1
    exact absent member

def rwArcPorts (edge : RegularWireArc) : Nat × Nat :=
  (edge.wire.origin, edge.wire.destination)

theorem rw_same_endpoints_same_arc (edges : List RegularWireArc)
    (unique : (edges.map rwArcPorts).Nodup) (a b : RegularWireArc)
    (aMember : a ∈ edges) (bMember : b ∈ edges) (pair : rwArcPorts a = rwArcPorts b) : a = b := by
  induction edges with
  | nil => simp at aMember
  | cons first rest ih =>
    simp only [List.map_cons, List.nodup_cons] at unique
    rcases List.mem_cons.mp aMember with aFirst | aRest
    · subst a
      rcases List.mem_cons.mp bMember with equal | bRest
      · exact equal.symm
      · exact False.elim (unique.1 (pair.symm ▸ List.mem_map_of_mem bRest))
    · rcases List.mem_cons.mp bMember with bFirst | bRest
      · subst b
        exact False.elim (unique.1 (pair ▸ List.mem_map_of_mem aRest))
      · exact ih unique.2 aRest bRest

theorem rw_physical_pairs_unique (query : RegularWireQuery) (checked : rwQueryWellFormed query = true) :
    (query.edges.map rwArcPorts).Nodup := by
  simp only [rwQueryWellFormed, Bool.and_eq_true] at checked
  exact rw_boolean_nodup _ checked.1.1.1.2

private theorem rw_route_head {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost) :
    vertices.headD 0 = source := by
  cases route <;> rfl

theorem rw_route_values_unique {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target one two : Nat} {vertices : List Nat} {price otherPrice : Int}
    (unique : (edges.map rwArcPorts).Nodup)
    (first : RegularWirePath edges alphabet dfa lane source start target one vertices price)
    (second : RegularWirePath edges alphabet dfa lane source start target two vertices otherPrice) :
    one = two ∧ price = otherPrice := by
  induction first generalizing two otherPrice with
  | stop vertex state =>
    cases second with
    | stop => simp
    | advance _ _ _ _ _ _ _ _ _ _ _ _ _ rest => cases rest
  | advance start next target initial final label fee remainder mask suffix listed owns valid rt ih =>
    cases second with
    | stop => cases rt
    | advance _ next' _ _ final' label' fee' remainder' mask' _ listed' owns' valid' rt' =>
      have destination : next = next' := (rw_route_head rt).symm.trans (rw_route_head rt')
      subst next'
      have same := rw_same_endpoints_same_arc edges unique _ _ listed listed' rfl
      have symbol : label = label' := congrArg RegularWireArc.symbol same
      have amount : fee = fee' := congrArg (fun arc => arc.wire.cost) same
      subst label'
      obtain ⟨finish, cost⟩ := ih rt'
      exact ⟨finish, by omega⟩

private theorem rw_valid_table_step (alphabet : List String) (dfa : RegularWireDFA)
    (nonempty : 0 < dfa.transitions.length)
    (bounded : ∀ row ∈ dfa.transitions, ∀ value ∈ row, value < dfa.transitions.length)
    (state : Nat) (symbol : String) : rwNext alphabet dfa state symbol < dfa.transitions.length := by
  unfold rwNext
  cases selected : dfa.transitions[state]? with
  | none => simpa [selected] using nonempty
  | some row =>
    have member : row ∈ dfa.transitions := List.mem_iff_getElem?.mpr ⟨state, selected⟩
    change (row[alphabet.idxOf symbol]?).getD 0 < dfa.transitions.length
    cases column : row[alphabet.idxOf symbol]? with
    | none => exact nonempty
    | some value => exact bounded row member value (List.mem_iff_getElem?.mpr ⟨_, column⟩)

private theorem rw_apply_valid_language {edges : List RegularWireArc} {alphabet : List String}
    {old : RegularWireDFA} {lane source first target finish : Nat} {vertices : List Nat} {cost : Int}
    (path : RegularWirePath edges alphabet old lane source first target finish vertices cost)
    (dfa : RegularWireDFA) (nonempty : 0 < dfa.transitions.length)
    (bounded : ∀ row ∈ dfa.transitions, ∀ value ∈ row, value < dfa.transitions.length)
    (state : Nat) (valid : state < dfa.transitions.length) :
    ∃ final, final < dfa.transitions.length ∧
      RegularWirePath edges alphabet dfa lane source state target final vertices cost := by
  induction path generalizing state with
  | stop vertex ignored => exact ⟨state, valid, .stop vertex state⟩
  | advance u v target start finish letter fee suffix mask tail listed owns allowed rest ih =>
    obtain ⟨final, finalValid, beyond⟩ :=
      ih (rwNext alphabet dfa state letter) (rw_valid_table_step alphabet dfa nonempty bounded state letter)
    exact ⟨final, finalValid, .advance u v target state final letter fee suffix mask tail listed owns valid beyond⟩

theorem rw_all_states_accept_equivalent (query : RegularWireQuery) (dfa : RegularWireDFA)
    (checked : rwTableValid query.alphabet.length dfa = true)
    (acceptAll : ∀ state, state < dfa.transitions.length → state ∈ dfa.accepting)
    (lane source target : Nat) (vertices : List Nat) (cost : Int) :
    rwAcceptsPath query dfa lane source target vertices cost ↔
      rwAcceptsPath query rwUnitDfa lane source target vertices cost := by
  constructor
  · rintro ⟨_, _, path⟩
    exact ⟨0, by simp [rwUnitDfa], rw_erase_lane_language path⟩
  · rintro ⟨_, _, path⟩
    simp only [rwTableValid, Bool.and_eq_true, decide_eq_true_eq] at checked
    have start := checked.1.1.1
    have positive : 0 < dfa.transitions.length := by omega
    have bounded (row : List Nat) (listed : row ∈ dfa.transitions) (value : Nat) (member : value ∈ row) :
        value < dfa.transitions.length := by
      have checks := List.all_eq_true.mp checked.2 row listed
      simp only [Bool.and_eq_true, decide_eq_true_eq] at checks
      exact of_decide_eq_true (List.all_eq_true.mp checks.2 value member)
    obtain ⟨final, valid, restored⟩ := rw_apply_valid_language path dfa positive bounded dfa.initial start
    exact ⟨final, acceptAll final valid, restored⟩

private theorem rw_route_edges_mono {small large : List RegularWireArc} {alphabet : List String}
    {dfa : RegularWireDFA} {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (path : RegularWirePath small alphabet dfa lane source start target finish vertices cost)
    (included : ∀ edge ∈ small, edge ∈ large) :
    RegularWirePath large alphabet dfa lane source start target finish vertices cost := by
  induction path with
  | stop vertex state => exact .stop vertex state
  | advance u v target start finish label fee suffix mask tail listed owns valid rest ih =>
    exact .advance u v target start finish label fee suffix mask tail (included _ listed) owns valid ih

private theorem rw_append_via_owned_arc {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start u v entry target finish mask : Nat} {left right : List Nat} {first charge last : Int} {label : String}
    (before : RegularWirePath edges alphabet dfa lane source start u entry left first)
    (listed : ⟨⟨u, v, charge, mask⟩, label⟩ ∈ edges) (owns : mwOwns lane ⟨u, v, charge, mask⟩ = true)
    (valid : entry < dfa.transitions.length)
    (after : RegularWirePath edges alphabet dfa lane v (rwNext alphabet dfa entry label) target finish right last) :
    RegularWirePath edges alphabet dfa lane source start target finish (left ++ right) (first + charge + last) := by
  induction before with
  | stop vertex state =>
    simpa using (RegularWirePath.advance vertex v target state finish label charge last mask right listed owns valid after)
  | advance a b stop initial final symbol fee suffix code tail found allowed stateOk rest ih =>
    have joined := RegularWirePath.advance a b target initial finish symbol fee (suffix + charge + last)
      code (tail ++ right) found allowed stateOk (ih listed owns valid after)
    simpa only [List.cons_append, Int.add_assoc] using joined

theorem rw_concatenate_across_cut {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start entry target finish cut : Nat} {left right : List Nat} {first last : Int}
    (bridge : RegularWireArc) (owned : bridge ∈ rwCrossingEdges edges lane cut) (valid : entry < dfa.transitions.length)
    (before : RegularWirePath (rwLeftEdges edges cut) alphabet dfa lane source start bridge.wire.origin entry left first)
    (after : RegularWirePath (rwRightEdges edges cut) alphabet dfa lane bridge.wire.destination
      (rwNext alphabet dfa entry bridge.symbol) target finish right last) :
    RegularWirePath edges alphabet dfa lane source start target finish (left ++ right) (first + bridge.wire.cost + last) := by
  obtain ⟨listed, checks⟩ := List.mem_filter.mp owned
  simp only [Bool.and_eq_true] at checks
  obtain ⟨⟨u, v, fee, mask⟩, label⟩ := bridge
  exact rw_append_via_owned_arc (rw_route_edges_mono before (fun _ found => (List.mem_filter.mp found).1))
    listed checks.1 valid (rw_route_edges_mono after (fun _ found => (List.mem_filter.mp found).1))

theorem rw_canonical_route_values_unique (query : RegularWireQuery) (checked : rwQueryWellFormed query = true)
    (dfa : RegularWireDFA) (lane source initial target final otherFinal : Nat)
    (vertices : List Nat) (cost otherCost : Int)
    (first : RegularWirePath query.edges query.alphabet dfa lane source initial target final vertices cost)
    (second : RegularWirePath query.edges query.alphabet dfa lane source initial target otherFinal vertices otherCost) :
    final = otherFinal ∧ cost = otherCost := by
  exact rw_route_values_unique (rw_physical_pairs_unique query checked) first second
