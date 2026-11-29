import Std

structure DagWireArc where
  origin : Nat
  destination : Nat
  cost : Int
  deriving DecidableEq, Repr

structure DagWireQuery where
  vertexCount : Nat
  source0 : Nat
  source1 : Nat
  target0 : Nat
  target1 : Nat
  edges : List DagWireArc

structure DagWireWitness where
  digest : String
  cost : Int
  path0 : List Nat
  path1 : List Nat

def dagJsonArray (entries : List String) : String :=
  "[" ++ ",".intercalate entries ++ "]"

def dagJsonArc (arc : DagWireArc) : String :=
  dagJsonArray [toString arc.origin, toString arc.destination, "\"" ++ toString arc.cost ++ "\""]

def dagJsonQuery (query : DagWireQuery) : String :=
  "{\"schema_version\":\"truth-harness.disjoint-dag-cost-spectrum.v0\",\"vertex_count\":" ++
    toString query.vertexCount ++ ",\"sources\":" ++ dagJsonArray [toString query.source0, toString query.source1] ++
    ",\"targets\":" ++ dagJsonArray [toString query.target0, toString query.target1] ++
    ",\"edges\":" ++ dagJsonArray (query.edges.map dagJsonArc) ++ "}\n"

def dagJsonWitness (witness : DagWireWitness) : String :=
  "{\"schema_version\":\"truth-harness.disjoint-dag-witness.v0\",\"query_sha256\":\"" ++
    witness.digest ++ "\",\"cost\":\"" ++ toString witness.cost ++ "\",\"paths\":" ++
    dagJsonArray [dagJsonArray (witness.path0.map toString), dagJsonArray (witness.path1.map toString)] ++ "}\n"

inductive DagWirePath (edges : List DagWireArc) : Nat → Nat → List Nat → Int → Prop where
  | stop (vertex : Nat) : DagWirePath edges vertex vertex [vertex] 0
  | advance (u v target : Nat) (fee suffixCost : Int) (tail : List Nat)
      (allowed : ⟨u, v, fee⟩ ∈ edges)
      (rest : DagWirePath edges v target tail suffixCost) :
      DagWirePath edges u target (u :: tail) (fee + suffixCost)

def dagWireFindEdge (edges : List DagWireArc) (origin destination : Nat) : Option DagWireArc :=
  edges.find? (fun edge => edge.origin == origin && edge.destination == destination)

def dagWireCost (edges : List DagWireArc) : List Nat → Option Int
  | [] => none
  | [_] => some 0
  | origin :: next :: tail => do
    let edge ← dagWireFindEdge edges origin next
    let suffix ← dagWireCost edges (next :: tail)
    pure (edge.cost + suffix)

theorem dag_wire_cost_sound (edges : List DagWireArc) (path : List Nat) (cost : Int)
    (checked : dagWireCost edges path = some cost) :
    DagWirePath edges (path.headD 0) (path.getLastD 0) path cost := by
  induction path generalizing cost with
  | nil => simp [dagWireCost] at checked
  | cons origin tail ih =>
    cases tail with
    | nil =>
      simp [dagWireCost] at checked
      subst cost
      exact .stop origin
    | cons destination rest =>
      cases found : dagWireFindEdge edges origin destination with
      | none => simp [dagWireCost, found] at checked
      | some edge =>
        cases next : dagWireCost edges (destination :: rest) with
        | none => simp [dagWireCost, found, next] at checked
        | some suffix =>
          have members := List.mem_of_find?_eq_some found
          have endpoints := List.find?_some found
          simp at endpoints
          simp [dagWireCost, found, next] at checked
          subst cost
          have legal : (⟨origin, destination, edge.cost⟩ : DagWireArc) ∈ edges := by
            cases edge
            simp_all
          have added := DagWirePath.advance origin destination ((destination :: rest).getLastD 0)
            edge.cost suffix (destination :: rest) legal (ih suffix next)
          simpa using added

def dagWireCharge (gate : Nat) (price : Int) (vertex : Nat) : Int :=
  if vertex = gate then price else 0

private theorem dag_wire_charge_absent (vertices : List Nat) (gate : Nat) (price : Int)
    (absent : gate ∉ vertices) : (vertices.map (dagWireCharge gate price)).sum = 0 := by
  induction vertices with
  | nil => rfl
  | cons head tail previous =>
    have headAbsent : head ≠ gate := by
      intro same
      subst head
      exact absent List.mem_cons_self
    have tailAbsent : gate ∉ tail := fun member => absent (List.mem_cons_of_mem _ member)
    have headZero : dagWireCharge gate price head = 0 := by simp [dagWireCharge, headAbsent]
    simp [headZero, previous tailAbsent]

private theorem dag_wire_charge_once (vertices : List Nat) (gate : Nat) (price : Int)
    (nonnegative : 0 ≤ price) (unique : vertices.Nodup) :
    (vertices.map (dagWireCharge gate price)).sum ≤ price := by
  induction vertices with
  | nil => simpa using nonnegative
  | cons head tail previous =>
    obtain ⟨absent, tailUnique⟩ := List.nodup_cons.mp unique
    by_cases same : head = gate
    · subst head
      have charged : dagWireCharge gate price gate = price := by simp [dagWireCharge]
      simp [charged, dag_wire_charge_absent tail gate price absent]
    · have headZero : dagWireCharge gate price head = 0 := by simp [dagWireCharge, same]
      simpa [headZero] using previous tailUnique

private theorem dag_wire_path_potential {edges : List DagWireArc} {source target : Nat}
    {vertices : List Nat} {cost : Int} (path : DagWirePath edges source target vertices cost)
    (distance charge : Nat → Int)
    (bounded : ∀ edge, edge ∈ edges →
      distance edge.destination ≤ distance edge.origin + edge.cost + charge edge.destination) :
    distance target ≤ distance source + cost + (vertices.map charge).sum - charge source := by
  induction path with
  | stop vertex => simp
  | advance u v target fee suffixCost tail allowed rest previous =>
    have bound := bounded ⟨u, v, fee⟩ allowed
    simp only [List.map_cons, List.sum_cons]
    change distance v ≤ distance u + fee + charge v at bound
    omega

theorem dag_wire_priced_lower_bound (query : DagWireQuery) (gate : Nat) (price : Int)
    (leftPotential rightPotential : Nat → Int) (nonnegative : 0 ≤ price)
    (zeroLeft : leftPotential query.source0 = 0) (zeroRight : rightPotential query.source1 = 0)
    (leftBounds : ∀ edge, edge ∈ query.edges →
      leftPotential edge.destination ≤ leftPotential edge.origin + edge.cost + dagWireCharge gate price edge.destination)
    (rightBounds : ∀ edge, edge ∈ query.edges →
      rightPotential edge.destination ≤ rightPotential edge.origin + edge.cost + dagWireCharge gate price edge.destination)
    (left right : List Nat) (leftCost rightCost : Int)
    (leftPath : DagWirePath query.edges query.source0 query.target0 left leftCost)
    (rightPath : DagWirePath query.edges query.source1 query.target1 right rightCost)
    (disjoint : (left ++ right).Nodup) :
    leftPotential query.target0 + rightPotential query.target1 - price ≤ leftCost + rightCost := by
  let charge := dagWireCharge gate price
  have leftBound := dag_wire_path_potential leftPath leftPotential charge leftBounds
  have rightBound := dag_wire_path_potential rightPath rightPotential charge rightBounds
  have paidOnce := dag_wire_charge_once (left ++ right) gate price nonnegative disjoint
  change ((left ++ right).map charge).sum ≤ price at paidOnce
  rw [List.map_append, List.sum_append] at paidOnce
  have startNonnegative (vertex : Nat) : 0 ≤ charge vertex := by
    dsimp [charge, dagWireCharge]
    split <;> omega
  have nonnegativeLeft := startNonnegative query.source0
  have nonnegativeRight := startNonnegative query.source1
  omega

def dagWireEdgeCheck (query : DagWireQuery) (gate : Nat) (price : Int) (distance : Nat → Int) : Bool :=
  query.edges.all fun edge => decide
    (distance edge.destination ≤ distance edge.origin + edge.cost + dagWireCharge gate price edge.destination)

theorem dag_wire_edge_check_sound (query : DagWireQuery) (gate : Nat) (price : Int) (distance : Nat → Int)
    (checked : dagWireEdgeCheck query gate price distance = true) (edge : DagWireArc) (listed : edge ∈ query.edges) :
    distance edge.destination ≤ distance edge.origin + edge.cost + dagWireCharge gate price edge.destination :=
  of_decide_eq_true (List.all_eq_true.mp checked edge listed)

def DagWireOptimal (query : DagWireQuery) (w : DagWireWitness) : Prop :=
  (∃ leftCost rightCost,
    DagWirePath query.edges query.source0 query.target0 w.path0 leftCost ∧
    DagWirePath query.edges query.source1 query.target1 w.path1 rightCost ∧
    (w.path0 ++ w.path1).Nodup ∧ leftCost + rightCost = w.cost) ∧
  ∀ left right leftCost rightCost,
    DagWirePath query.edges query.source0 query.target0 left leftCost →
    DagWirePath query.edges query.source1 query.target1 right rightCost →
    (left ++ right).Nodup → w.cost ≤ leftCost + rightCost

def canonicalDagQueryText : String := "{\"schema_version\":\"truth-harness.disjoint-dag-cost-spectrum.v0\",\"vertex_count\":6,\"sources\":[0,1],\"targets\":[4,5],\"edges\":[[0,2,\"-9007199254740993\"],[1,2,\"0\"],[2,4,\"9007199254740993\"],[2,5,\"0\"],[0,3,\"9007199254741093\"],[3,4,\"-9007199254741090\"],[1,5,\"7\"]]}\n"
def canonicalDagWitnessText : String := "{\"schema_version\":\"truth-harness.disjoint-dag-witness.v0\",\"query_sha256\":\"6db4507fc1d63ac63e7c18c745ddc520bcf10e22403c3173ea6f6616937e04c6\",\"cost\":\"3\",\"paths\":[[0,3,4],[1,2,5]]}\n"
def canonicalDagClaimCost : Int := 3

private def decodedDagQuery : DagWireQuery :=
  ⟨6, 0, 1, 4, 5, [⟨0, 2, (-9007199254740993)⟩, ⟨1, 2, 0⟩, ⟨2, 4, 9007199254740993⟩, ⟨2, 5, 0⟩, ⟨0, 3, 9007199254741093⟩, ⟨3, 4, (-9007199254741090)⟩, ⟨1, 5, 7⟩]⟩
private def decodedDagWitness : DagWireWitness :=
  ⟨"6db4507fc1d63ac63e7c18c745ddc520bcf10e22403c3173ea6f6616937e04c6", 3, [0, 3, 4], [1, 2, 5]⟩
private def dagLeftDistances (vertex : Nat) : Int := ([0, 0, (-9007199254740990), 9007199254741093, 3, (-9007199254740990)] : List Int)[vertex]?.getD 0
private def dagRightDistances (vertex : Nat) : Int := ([9007199254740993, 0, 3, 18014398509482086, 9007199254740996, 3] : List Int)[vertex]?.getD 0
private def dagPricedVertex : Nat := 2
private def dagVertexPrice : Int := 3

set_option maxRecDepth 8192 in
set_option maxHeartbeats 1000000 in
theorem dag_wire_optimum :
    ∃ query witness, dagJsonQuery query = canonicalDagQueryText ∧
      dagJsonWitness witness = canonicalDagWitnessText ∧ witness.cost = canonicalDagClaimCost ∧
      DagWireOptimal query witness := by
  refine ⟨decodedDagQuery, decodedDagWitness, by decide, by decide, by decide, ?_⟩
  constructor
  · let leftCost := (dagWireCost decodedDagQuery.edges decodedDagWitness.path0).getD 0
    let rightCost := (dagWireCost decodedDagQuery.edges decodedDagWitness.path1).getD 0
    refine ⟨leftCost, rightCost, ?_, ?_, by decide, by decide⟩
    · exact dag_wire_cost_sound decodedDagQuery.edges decodedDagWitness.path0 leftCost (by decide)
    · exact dag_wire_cost_sound decodedDagQuery.edges decodedDagWitness.path1 rightCost (by decide)
  · intro left right leftCost rightCost leftPath rightPath disjoint
    have costEq : decodedDagWitness.cost = dagLeftDistances decodedDagQuery.target0 +
        dagRightDistances decodedDagQuery.target1 - dagVertexPrice := by decide
    rw [costEq]
    apply dag_wire_priced_lower_bound decodedDagQuery dagPricedVertex dagVertexPrice
      dagLeftDistances dagRightDistances (by decide) (by decide) (by decide)
      (dag_wire_edge_check_sound decodedDagQuery dagPricedVertex dagVertexPrice dagLeftDistances (by decide))
      (dag_wire_edge_check_sound decodedDagQuery dagPricedVertex dagVertexPrice dagRightDistances (by decide))
      left right leftCost rightCost leftPath rightPath disjoint
