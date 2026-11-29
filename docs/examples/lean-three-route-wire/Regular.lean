structure RegularWireDFA where
  initial : Nat
  accepting : List Nat
  transitions : List (List Nat)

structure RegularWireArc where
  wire : MaskedWireArc
  symbol : String

structure RegularWireQuery where
  vertexCount : Nat
  source0 : Nat
  source1 : Nat
  source2 : Nat
  target0 : Nat
  target1 : Nat
  target2 : Nat
  alphabet : List String
  dfa0 : RegularWireDFA
  dfa1 : RegularWireDFA
  dfa2 : RegularWireDFA
  edges : List RegularWireArc

def rwJsonLetter (letter : String) : String := "\"" ++ letter ++ "\""

def rwJsonDFA (dfa : RegularWireDFA) : String :=
  "{\"initial\":" ++ toString dfa.initial ++ ",\"accepting\":" ++ mwJsonArray (dfa.accepting.map toString) ++
    ",\"transitions\":" ++ mwJsonArray (dfa.transitions.map fun row => mwJsonArray (row.map toString)) ++ "}"

def rwJsonArc (arc : RegularWireArc) : String :=
  mwJsonArray [toString arc.wire.origin, toString arc.wire.destination, rwJsonLetter (toString arc.wire.cost),
    toString arc.wire.mask, rwJsonLetter arc.symbol]

def rwQueryParts (query : RegularWireQuery) : List String :=
  ["{\"schema_version\":\"truth-harness.three-route-language-spectrum.v0\",\"vertex_count\":",
    toString query.vertexCount, ",\"sources\":",
    mwJsonArray [toString query.source0, toString query.source1, toString query.source2],
    ",\"targets\":", mwJsonArray [toString query.target0, toString query.target1, toString query.target2],
    ",\"alphabet\":", mwJsonArray (query.alphabet.map rwJsonLetter), ",\"automata\":[", rwJsonDFA query.dfa0, ",",
    rwJsonDFA query.dfa1, ",", rwJsonDFA query.dfa2, "],\"edges\":["] ++
    (query.edges.map rwJsonArc).intersperse "," ++ ["]}\n"]

def rwJsonQuery (query : RegularWireQuery) : String := String.join (rwQueryParts query)

def rwWitnessParts (witness : MaskedWireWitness) : List String :=
  ["{\"schema_version\":\"truth-harness.three-route-language-witness.v0\",\"query_sha256\":\"", witness.digest,
    "\",\"cost\":\"", toString witness.cost, "\",\"paths\":["] ++ mwPathParts witness.path0 ++ [","] ++
    mwPathParts witness.path1 ++ [","] ++ mwPathParts witness.path2 ++ ["]}\n"]

def rwJsonWitness (witness : MaskedWireWitness) : String := String.join (rwWitnessParts witness)

def rwTableValid (alphabetSize : Nat) (dfa : RegularWireDFA) : Bool :=
  let count := dfa.transitions.length
  decide (dfa.initial < count ∧ count ≤ 16 ∧ dfa.accepting.Nodup) &&
    dfa.accepting.all (fun state => decide (state < count)) &&
    dfa.transitions.all (fun row => decide (row.length = alphabetSize) && row.all fun state => decide (state < count))

def rwNoDup [BEq α] : List α → Bool
  | [] => true
  | first :: rest => !(rest.contains first) && rwNoDup rest

def rwQueryWellFormed (query : RegularWireQuery) : Bool :=
  let n : Nat := query.vertexCount
  let alphabet : List String := query.alphabet
  let terminals : List Nat := [query.source0, query.source1, query.source2, query.target0, query.target1, query.target2]
  let pairs : List (Nat × Nat) := query.edges.map fun arc => (arc.wire.origin, arc.wire.destination)
  decide (0 < n ∧ n ≤ 128 ∧ 0 < alphabet.length ∧ alphabet.length ≤ 8) &&
    rwNoDup alphabet && rwNoDup pairs &&
    terminals.all (fun vertex => decide (vertex < n)) &&
    [query.dfa0, query.dfa1, query.dfa2].all (rwTableValid alphabet.length) &&
    query.edges.all (fun arc => decide (arc.wire.origin < arc.wire.destination ∧ arc.wire.destination < n ∧
      1 ≤ arc.wire.mask ∧ arc.wire.mask ≤ 7 ∧ arc.symbol ∈ alphabet))

def rwNext (alphabet : List String) (dfa : RegularWireDFA) (state : Nat) (symbol : String) : Nat :=
  ((dfa.transitions[state]?.getD [])[alphabet.idxOf symbol]?).getD 0

inductive RegularWirePath (edges : List RegularWireArc) (alphabet : List String) (dfa : RegularWireDFA) (lane : Nat) :
    Nat → Nat → Nat → Nat → List Nat → Int → Prop where
  | stop (vertex state : Nat) : RegularWirePath edges alphabet dfa lane vertex state vertex state [vertex] 0
  | advance (u v target start finish : Nat) (symbol : String) (fee suffix : Int) (mask : Nat) (tail : List Nat)
      (listed : ⟨⟨u, v, fee, mask⟩, symbol⟩ ∈ edges) (owns : mwOwns lane ⟨u, v, fee, mask⟩ = true)
      (valid : start < dfa.transitions.length)
      (rest : RegularWirePath edges alphabet dfa lane v (rwNext alphabet dfa start symbol) target finish tail suffix) :
      RegularWirePath edges alphabet dfa lane u start target finish (u :: tail) (fee + suffix)

def rwAcceptsPath (query : RegularWireQuery) (dfa : RegularWireDFA) (lane source target : Nat)
    (path : List Nat) (cost : Int) : Prop :=
  ∃ final, final ∈ dfa.accepting ∧ RegularWirePath query.edges query.alphabet dfa lane source dfa.initial target final path cost

def rwFindEdge (edges : List RegularWireArc) (lane u v : Nat) : Option RegularWireArc :=
  edges.find? fun arc => arc.wire.origin == u && arc.wire.destination == v && mwOwns lane arc.wire

def rwPathCost (edges : List RegularWireArc) (alphabet : List String) (dfa : RegularWireDFA)
    (lane state : Nat) : List Nat → Option (Nat × Int)
  | [] => none
  | [_] => some (state, 0)
  | u :: v :: rest => do
    if state < dfa.transitions.length then
      let arc ← rwFindEdge edges lane u v
      let (final, cost) ← rwPathCost edges alphabet dfa lane (rwNext alphabet dfa state arc.symbol) (v :: rest)
      pure (final, arc.wire.cost + cost)
    else none

theorem rw_path_cost_sound (edges : List RegularWireArc) (alphabet : List String) (dfa : RegularWireDFA) (lane : Nat)
    (path : List Nat) (state final : Nat) (cost : Int)
    (checked : rwPathCost edges alphabet dfa lane state path = some (final, cost)) :
    RegularWirePath edges alphabet dfa lane (path.headD 0) state (path.getLastD 0) final path cost := by
  induction path generalizing state final cost with
  | nil => simp [rwPathCost] at checked
  | cons u tail ih =>
    cases tail with
    | nil =>
      simp [rwPathCost] at checked
      obtain ⟨rfl, rfl⟩ := checked
      exact .stop u state
    | cons v rest =>
      by_cases valid : state < dfa.transitions.length
      · cases found : rwFindEdge edges lane u v with
        | none => simp [rwPathCost, valid, found] at checked
        | some arc =>
          cases next : rwPathCost edges alphabet dfa lane (rwNext alphabet dfa state arc.symbol) (v :: rest) with
          | none => simp [rwPathCost, valid, found, next] at checked
          | some output =>
            rcases output with ⟨q, suffix⟩
            have member := List.mem_of_find?_eq_some found
            have conditions := List.find?_some found
            simp at conditions
            obtain ⟨⟨atOrigin, atDestination⟩, owns⟩ := conditions
            rcases arc with ⟨⟨origin, destination, fee, mask⟩, symbol⟩
            dsimp at atOrigin atDestination
            subst origin
            subst destination
            simp [rwPathCost, valid, found, next] at checked
            obtain ⟨rfl, rfl⟩ := checked
            exact .advance u v ((v :: rest).getLastD 0) state q symbol fee suffix mask (v :: rest)
              member owns valid (ih _ _ _ next)
      · simp [rwPathCost, valid] at checked

private theorem rw_path_potential {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source initial target final : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source initial target final vertices cost)
    (potential : Nat → Nat → Int) (charge : Nat → Int)
    (edge : ∀ arc, arc ∈ edges → mwOwns lane arc.wire = true → ∀ state, state < dfa.transitions.length →
      potential arc.wire.destination (rwNext alphabet dfa state arc.symbol) ≤
        potential arc.wire.origin state + arc.wire.cost + charge arc.wire.destination) :
    potential target final ≤ potential source initial + cost + (vertices.map charge).sum - charge source := by
  induction route with
  | stop v st => simp
  | advance u v target st finish symbol fee suffix mask tail listed owns valid rest ih =>
    have starts : ∃ remaining, tail = v :: remaining := by
      cases rest with
      | stop => exact ⟨[], rfl⟩
      | advance _ _ _ _ _ _ _ _ _ rest => exact ⟨rest, rfl⟩
    obtain ⟨remaining, rfl⟩ := starts
    have hop := edge ⟨⟨u, v, fee, mask⟩, symbol⟩ listed owns st valid
    change potential v (rwNext alphabet dfa st symbol) ≤ potential u st + fee + charge v at hop
    simp only [List.map_cons, List.sum_cons] at ih ⊢
    omega

def rwEdgeCheck (query : RegularWireQuery) (dfa : RegularWireDFA) (lane : Nat)
    (fees : List (Nat × Int)) (potential : Nat → Nat → Int) : Bool :=
  query.edges.all fun arc => !mwOwns lane arc.wire || (List.range dfa.transitions.length).all fun state =>
    decide (potential arc.wire.destination (rwNext query.alphabet dfa state arc.symbol) ≤
      potential arc.wire.origin state + arc.wire.cost + mwPrice fees arc.wire.destination)

theorem rw_edge_check_sound (query : RegularWireQuery) (dfa : RegularWireDFA) (lane : Nat)
    (fees : List (Nat × Int)) (potential : Nat → Nat → Int)
    (checked : rwEdgeCheck query dfa lane fees potential = true)
    (arc : RegularWireArc) (listed : arc ∈ query.edges) (owns : mwOwns lane arc.wire = true)
    (state : Nat) (valid : state < dfa.transitions.length) :
    potential arc.wire.destination (rwNext query.alphabet dfa state arc.symbol) ≤
      potential arc.wire.origin state + arc.wire.cost + mwPrice fees arc.wire.destination := by
  unfold rwEdgeCheck at checked
  have row := List.all_eq_true.mp checked arc listed
  simp only [owns, Bool.not_true, Bool.false_or] at row
  exact of_decide_eq_true (List.all_eq_true.mp row state (List.mem_range.mpr valid))

def rwFinalCheck (dfa : RegularWireDFA) (terminal : Nat) (potential : Nat → Nat → Int) (bound : Int) : Bool :=
  dfa.accepting.all fun state => decide (bound ≤ potential terminal state)

private theorem rw_final_check_sound (dfa : RegularWireDFA) (terminal : Nat) (potential : Nat → Nat → Int)
    (bound : Int) (checked : rwFinalCheck dfa terminal potential bound = true)
    (state : Nat) (accepts : state ∈ dfa.accepting) : bound ≤ potential terminal state :=
  of_decide_eq_true (List.all_eq_true.mp checked state accepts)

def RWLowerBound (query : RegularWireQuery) (bound : Int) : Prop :=
  ∀ v0 v1 v2 c0 c1 c2,
    rwAcceptsPath query query.dfa0 0 query.source0 query.target0 v0 c0 →
    rwAcceptsPath query query.dfa1 1 query.source1 query.target1 v1 c1 →
    rwAcceptsPath query query.dfa2 2 query.source2 query.target2 v2 c2 →
    (v0 ++ v1 ++ v2).Nodup → bound ≤ c0 + c1 + c2

def RegularWireOptimal (query : RegularWireQuery) (witness : MaskedWireWitness) : Prop :=
  (∃ c0 c1 c2,
    rwAcceptsPath query query.dfa0 0 query.source0 query.target0 witness.path0 c0 ∧
    rwAcceptsPath query query.dfa1 1 query.source1 query.target1 witness.path1 c1 ∧
    rwAcceptsPath query query.dfa2 2 query.source2 query.target2 witness.path2 c2 ∧
    (witness.path0 ++ witness.path1 ++ witness.path2).Nodup ∧ c0 + c1 + c2 = witness.cost) ∧
  RWLowerBound query witness.cost

theorem rw_priced_lower (query : RegularWireQuery) (fees : List (Nat × Int))
    (d0 d1 d2 : Nat → Nat → Int) (a0 a1 a2 : Int)
    (nonnegative : ∀ price, price ∈ fees → 0 ≤ price.2)
    (start0 : d0 query.source0 query.dfa0.initial = 0)
    (start1 : d1 query.source1 query.dfa1.initial = 0)
    (start2 : d2 query.source2 query.dfa2.initial = 0)
    (edge0 : rwEdgeCheck query query.dfa0 0 fees d0 = true)
    (edge1 : rwEdgeCheck query query.dfa1 1 fees d1 = true)
    (edge2 : rwEdgeCheck query query.dfa2 2 fees d2 = true)
    (end0 : rwFinalCheck query.dfa0 query.target0 d0 a0 = true)
    (end1 : rwFinalCheck query.dfa1 query.target1 d1 a1 = true)
    (end2 : rwFinalCheck query.dfa2 query.target2 d2 a2 = true) :
    RWLowerBound query (a0 + a1 + a2 - (fees.map Prod.snd).sum) := by
  intro v0 v1 v2 c0 c1 c2 route0 route1 route2 disjoint
  obtain ⟨q0, accept0, path0⟩ := route0
  obtain ⟨q1, accept1, path1⟩ := route1
  obtain ⟨q2, accept2, path2⟩ := route2
  let charge := mwPrice fees
  have bound0 := rw_path_potential path0 d0 charge (rw_edge_check_sound query query.dfa0 0 fees d0 edge0)
  have bound1 := rw_path_potential path1 d1 charge (rw_edge_check_sound query query.dfa1 1 fees d1 edge1)
  have bound2 := rw_path_potential path2 d2 charge (rw_edge_check_sound query query.dfa2 2 fees d2 edge2)
  have final0 := rw_final_check_sound query.dfa0 query.target0 d0 a0 end0 q0 accept0
  have final1 := rw_final_check_sound query.dfa1 query.target1 d1 a1 end1 q1 accept1
  have final2 := rw_final_check_sound query.dfa2 query.target2 d2 a2 end2 q2 accept2
  have paid := mw_prices_once fees (v0 ++ v1 ++ v2) nonnegative disjoint
  change ((v0 ++ v1 ++ v2).map charge).sum ≤ (fees.map Prod.snd).sum at paid
  simp only [List.map_append, List.sum_append] at paid
  have source0 : 0 ≤ charge query.source0 := mw_price_nonnegative fees nonnegative _
  have source1 : 0 ≤ charge query.source1 := mw_price_nonnegative fees nonnegative _
  have source2 : 0 ≤ charge query.source2 := mw_price_nonnegative fees nonnegative _
  omega
