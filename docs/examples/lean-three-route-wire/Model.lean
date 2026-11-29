import Std

structure MaskedWireArc where
  origin : Nat
  destination : Nat
  cost : Int
  mask : Nat
  deriving DecidableEq, Repr

structure MaskedWireQuery where
  vertexCount : Nat
  source0 : Nat
  source1 : Nat
  source2 : Nat
  target0 : Nat
  target1 : Nat
  target2 : Nat
  edges : List MaskedWireArc

structure MaskedWireWitness where
  digest : String
  cost : Int
  path0 : List Nat
  path1 : List Nat
  path2 : List Nat

def mwJsonArray (entries : List String) : String :=
  "[" ++ ",".intercalate entries ++ "]"

def mwJsonArc (arc : MaskedWireArc) : String :=
  mwJsonArray [toString arc.origin, toString arc.destination, "\"" ++ toString arc.cost ++ "\"",
    toString arc.mask]

def mwQueryParts (query : MaskedWireQuery) : List String :=
  ["{\"schema_version\":\"truth-harness.three-route-spectrum.v0\",\"vertex_count\":",
    toString query.vertexCount, ",\"sources\":",
    mwJsonArray [toString query.source0, toString query.source1, toString query.source2],
    ",\"targets\":", mwJsonArray [toString query.target0, toString query.target1, toString query.target2],
    ",\"edges\":["] ++ (query.edges.map mwJsonArc).intersperse "," ++ ["]}\n"]

def mwJsonQuery (query : MaskedWireQuery) : String := String.join (mwQueryParts query)

def mwPathParts (path : List Nat) : List String :=
  ["["] ++ (path.map toString).intersperse "," ++ ["]"]

def mwWitnessParts (witness : MaskedWireWitness) : List String :=
  ["{\"schema_version\":\"truth-harness.three-route-witness.v0\",\"query_sha256\":\"", witness.digest,
    "\",\"cost\":\"", toString witness.cost, "\",\"paths\":["] ++ mwPathParts witness.path0 ++ [","] ++
    mwPathParts witness.path1 ++ [","] ++ mwPathParts witness.path2 ++ ["]}\n"]

def mwJsonWitness (witness : MaskedWireWitness) : String := String.join (mwWitnessParts witness)

def mwOwns (label : Nat) (edge : MaskedWireArc) : Bool :=
  edge.mask.testBit label

inductive MaskedWirePath (edges : List MaskedWireArc) (label : Nat) : Nat → Nat → List Nat → Int → Prop where
  | stop (vertex : Nat) : MaskedWirePath edges label vertex vertex [vertex] 0
  | advance (u v target : Nat) (fee suffixCost : Int) (mask : Nat) (tail : List Nat)
      (allowed : ⟨u, v, fee, mask⟩ ∈ edges)
      (owned : mwOwns label ⟨u, v, fee, mask⟩ = true)
      (rest : MaskedWirePath edges label v target tail suffixCost) :
      MaskedWirePath edges label u target (u :: tail) (fee + suffixCost)

def mwFindEdge (edges : List MaskedWireArc) (label origin destination : Nat) : Option MaskedWireArc :=
  edges.find? (fun edge => edge.origin == origin && edge.destination == destination && mwOwns label edge)

def mwPathCost (edges : List MaskedWireArc) (label : Nat) : List Nat → Option Int
  | [] => none
  | [_] => some 0
  | origin :: next :: tail => do
    let edge ← mwFindEdge edges label origin next
    let suffix ← mwPathCost edges label (next :: tail)
    pure (edge.cost + suffix)

theorem mw_wire_cost_sound (edges : List MaskedWireArc) (label : Nat) (path : List Nat) (cost : Int)
    (checked : mwPathCost edges label path = some cost) :
    MaskedWirePath edges label (path.headD 0) (path.getLastD 0) path cost := by
  induction path generalizing cost with
  | nil => simp [mwPathCost] at checked
  | cons origin tail ih =>
    cases tail with
    | nil =>
      simp [mwPathCost] at checked
      subst cost
      exact .stop origin
    | cons destination rest =>
      cases found : mwFindEdge edges label origin destination with
      | none => simp [mwPathCost, found] at checked
      | some edge =>
        cases next : mwPathCost edges label (destination :: rest) with
        | none => simp [mwPathCost, found, next] at checked
        | some suffix =>
          have member := List.mem_of_find?_eq_some found
          have property := List.find?_some found
          simp at property
          simp [mwPathCost, found, next] at checked
          subst cost
          obtain ⟨⟨foundFrom, foundTo⟩, own⟩ := property
          cases edge with
          | mk oldFrom oldTo fee mask =>
            simp at foundFrom foundTo
            subst oldFrom
            subst oldTo
            have added := MaskedWirePath.advance origin destination ((destination :: rest).getLastD 0)
              fee suffix mask (destination :: rest) member own (ih suffix next)
            simpa using added

def mwOnePrice (site : Nat) (fee : Int) (vertex : Nat) : Int :=
  if vertex = site then fee else 0

def mwPrice (fees : List (Nat × Int)) (vertex : Nat) : Int :=
  match fees with
  | [] => 0
  | (site, fee) :: tail => mwOnePrice site fee vertex + mwPrice tail vertex

private theorem mw_price_nonnegative (fees : List (Nat × Int))
    (nonnegative : ∀ price, price ∈ fees → 0 ≤ price.2) (vertex : Nat) :
    0 ≤ mwPrice fees vertex := by
  induction fees with
  | nil => simp [mwPrice]
  | cons row tail ih =>
    have valid := nonnegative row List.mem_cons_self
    have rest := ih (fun p member => nonnegative p (List.mem_cons_of_mem _ member))
    rcases row with ⟨site, fee⟩
    simp only [mwPrice, mwOnePrice]
    split <;> omega

private theorem mw_price_absent (vertices : List Nat) (site : Nat) (fee : Int)
    (absent : site ∉ vertices) : (vertices.map (mwOnePrice site fee)).sum = 0 := by
  induction vertices with
  | nil => rfl
  | cons first rest ih =>
    have differs : first ≠ site := by
      intro same
      subst first
      exact absent List.mem_cons_self
    have restAbsent : site ∉ rest := fun member => absent (List.mem_cons_of_mem _ member)
    simp [mwOnePrice, differs, ih restAbsent]

private theorem mw_price_once (vertices : List Nat) (site : Nat) (fee : Int)
    (nonnegative : 0 ≤ fee) (unique : vertices.Nodup) : (vertices.map (mwOnePrice site fee)).sum ≤ fee := by
  induction vertices with
  | nil => simpa using nonnegative
  | cons first rest ih =>
    obtain ⟨absent, tailUnique⟩ := List.nodup_cons.mp unique
    by_cases same : first = site
    · subst first
      have paid : mwOnePrice site fee site = fee := by simp [mwOnePrice]
      simp [paid, mw_price_absent rest site fee absent]
    · simpa [mwOnePrice, same] using ih tailUnique

private theorem mw_sum_add (vertices : List Nat) (a b : Nat → Int) :
    (vertices.map fun v => a v + b v).sum = (vertices.map a).sum + (vertices.map b).sum := by
  induction vertices with
  | nil => simp
  | cons head rest ih =>
    simp only [List.map_cons, List.sum_cons, ih]
    omega

private theorem mw_prices_once (fees : List (Nat × Int)) (vertices : List Nat)
    (nonnegative : ∀ price, price ∈ fees → 0 ≤ price.2) (unique : vertices.Nodup) :
    (vertices.map (mwPrice fees)).sum ≤ (fees.map Prod.snd).sum := by
  induction fees with
  | nil =>
    clear nonnegative unique
    have zero : (vertices.map (mwPrice [])).sum = 0 := by
      induction vertices with
      | nil => rfl
      | cons _ rest ih =>
        change (0 : Int) + (rest.map (mwPrice [])).sum = 0
        rw [Int.zero_add, ih]
    simp [zero]
  | cons row rest ih =>
    have fee := nonnegative row List.mem_cons_self
    have previous := ih (fun p member => nonnegative p (List.mem_cons_of_mem _ member))
    rcases row with ⟨site, charge⟩
    have usedOnce := mw_price_once vertices site charge fee unique
    change (vertices.map fun v => mwOnePrice site charge v + mwPrice rest v).sum ≤
      charge + (rest.map Prod.snd).sum
    rw [mw_sum_add]
    omega

private theorem mw_path_potential {edges : List MaskedWireArc} {label source target : Nat}
    {vertices : List Nat} {cost : Int} (route : MaskedWirePath edges label source target vertices cost)
    (potential charge : Nat → Int)
    (bounded : ∀ edge, edge ∈ edges → mwOwns label edge = true →
      potential edge.destination ≤ potential edge.origin + edge.cost + charge edge.destination) :
    potential target ≤ potential source + cost + (vertices.map charge).sum - charge source := by
  induction route with
  | stop vertex => simp
  | advance u v target fee suffix mask tail allowed owned remaining previous =>
    have bound := bounded ⟨u, v, fee, mask⟩ allowed owned
    simp only [List.map_cons, List.sum_cons]
    change potential v ≤ potential u + fee + charge v at bound
    omega

theorem mw_priced_lower_bound (query : MaskedWireQuery) (fees : List (Nat × Int))
    (d0 d1 d2 : Nat → Int) (feesNonnegative : ∀ p, p ∈ fees → 0 ≤ p.2)
    (zero0 : d0 query.source0 = 0) (zero1 : d1 query.source1 = 0) (zero2 : d2 query.source2 = 0)
    (edge0 : ∀ e, e ∈ query.edges → mwOwns 0 e = true →
      d0 e.destination ≤ d0 e.origin + e.cost + mwPrice fees e.destination)
    (edge1 : ∀ e, e ∈ query.edges → mwOwns 1 e = true →
      d1 e.destination ≤ d1 e.origin + e.cost + mwPrice fees e.destination)
    (edge2 : ∀ e, e ∈ query.edges → mwOwns 2 e = true →
      d2 e.destination ≤ d2 e.origin + e.cost + mwPrice fees e.destination)
    (v0 v1 v2 : List Nat) (c0 c1 c2 : Int)
    (route0 : MaskedWirePath query.edges 0 query.source0 query.target0 v0 c0)
    (route1 : MaskedWirePath query.edges 1 query.source1 query.target1 v1 c1)
    (route2 : MaskedWirePath query.edges 2 query.source2 query.target2 v2 c2)
    (disjoint : (v0 ++ v1 ++ v2).Nodup) :
    d0 query.target0 + d1 query.target1 + d2 query.target2 - (fees.map Prod.snd).sum ≤ c0 + c1 + c2 := by
  let charge := mwPrice fees
  have bound0 := mw_path_potential route0 d0 charge edge0
  have bound1 := mw_path_potential route1 d1 charge edge1
  have bound2 := mw_path_potential route2 d2 charge edge2
  have feeBound := mw_prices_once fees (v0 ++ v1 ++ v2) feesNonnegative disjoint
  change ((v0 ++ v1 ++ v2).map charge).sum ≤ (fees.map Prod.snd).sum at feeBound
  simp only [List.map_append, List.sum_append] at feeBound
  have charge0 : 0 ≤ charge query.source0 := mw_price_nonnegative fees feesNonnegative _
  have charge1 : 0 ≤ charge query.source1 := mw_price_nonnegative fees feesNonnegative _
  have charge2 : 0 ≤ charge query.source2 := mw_price_nonnegative fees feesNonnegative _
  omega

def mwEdgeCheck (query : MaskedWireQuery) (label : Nat) (fees : List (Nat × Int))
    (potential : Nat → Int) : Bool :=
  query.edges.all fun edge => !mwOwns label edge ||
    decide (potential edge.destination ≤ potential edge.origin + edge.cost + mwPrice fees edge.destination)

theorem mw_edge_check_sound (query : MaskedWireQuery) (label : Nat) (fees : List (Nat × Int))
    (potential : Nat → Int) (checked : mwEdgeCheck query label fees potential = true)
    (edge : MaskedWireArc) (listed : edge ∈ query.edges) (owned : mwOwns label edge = true) :
    potential edge.destination ≤ potential edge.origin + edge.cost + mwPrice fees edge.destination := by
  unfold mwEdgeCheck at checked
  have check := List.all_eq_true.mp checked edge listed
  simpa [owned] using check

def mwFeeCheck (fees : List (Nat × Int)) : Bool :=
  fees.all fun fee => decide (0 ≤ fee.2)

theorem mw_fee_check_sound (fees : List (Nat × Int)) (checked : mwFeeCheck fees = true)
    (fee : Nat × Int) (member : fee ∈ fees) : 0 ≤ fee.2 :=
  of_decide_eq_true (List.all_eq_true.mp checked fee member)

def MaskedWireOptimal (query : MaskedWireQuery) (w : MaskedWireWitness) : Prop :=
  (∃ c0 c1 c2,
    MaskedWirePath query.edges 0 query.source0 query.target0 w.path0 c0 ∧
    MaskedWirePath query.edges 1 query.source1 query.target1 w.path1 c1 ∧
    MaskedWirePath query.edges 2 query.source2 query.target2 w.path2 c2 ∧
    (w.path0 ++ w.path1 ++ w.path2).Nodup ∧ c0 + c1 + c2 = w.cost) ∧
  ∀ v0 v1 v2 c0 c1 c2,
    MaskedWirePath query.edges 0 query.source0 query.target0 v0 c0 →
    MaskedWirePath query.edges 1 query.source1 query.target1 v1 c1 →
    MaskedWirePath query.edges 2 query.source2 query.target2 v2 c2 →
    (v0 ++ v1 ++ v2).Nodup → w.cost ≤ c0 + c1 + c2
