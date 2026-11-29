import Std

structure BFlowArc where
  source : Nat
  target : Nat
  lower : Int
  upper : Int
  cost : Int
  deriving DecidableEq

abbrev BFlow := List (BFlowArc × Int)
abbrev BFlowPrices := List (Nat × Int)

def bflowCharge (prices : BFlowPrices) (balance : Nat → Int) : Int :=
  match prices with
  | [] => 0
  | (v, p) :: rest => p * balance v + bflowCharge rest balance

def bflowPrice (prices : BFlowPrices) (vertex : Nat) : Int :=
  match prices with
  | [] => 0
  | (v, p) :: rest => (if vertex = v then p else 0) + bflowPrice rest vertex

def bflowIncident (row : BFlowArc × Int) (v : Nat) : Int :=
  (if row.1.source = v then row.2 else 0) - (if row.1.target = v then row.2 else 0)

def bflowNet (flow : BFlow) (v : Nat) : Int :=
  (flow.map fun row => bflowIncident row v).sum

def bflowCost (flow : BFlow) : Int :=
  (flow.map fun row => row.1.cost * row.2).sum

def bflowReduced (prices : BFlowPrices) (arc : BFlowArc) : Int :=
  arc.cost + bflowPrice prices arc.source - bflowPrice prices arc.target

def bflowArcFloor (prices : BFlowPrices) (arc : BFlowArc) : Int :=
  let reduced := bflowReduced prices arc
  reduced * (if reduced < 0 then arc.upper else arc.lower)

def bflowFloor (arcs : List BFlowArc) (balance : Nat → Int) (prices : BFlowPrices) : Int :=
  (arcs.map (bflowArcFloor prices)).sum - bflowCharge prices balance

def BFlowFeasible (arcs : List BFlowArc) (vertices : List Nat) (balance : Nat → Int) (flow : BFlow) : Prop :=
  flow.map Prod.fst = arcs ∧
    (∀ row ∈ flow, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper) ∧
    (∀ vertex ∈ vertices, bflowNet flow vertex = balance vertex)

private theorem bflow_charge_add (prices : BFlowPrices) (a b : Nat → Int) :
    bflowCharge prices (fun v => a v + b v) = bflowCharge prices a + bflowCharge prices b := by
  induction prices with
  | nil => rfl
  | cons head rest ih =>
    simp only [bflowCharge, Int.mul_add, ih]
    omega

private theorem bflow_charge_incident (prices : BFlowPrices) (row : BFlowArc × Int) :
    bflowCharge prices (bflowIncident row) =
      (bflowPrice prices row.1.source - bflowPrice prices row.1.target) * row.2 := by
  induction prices with
  | nil => simp [bflowCharge, bflowPrice]
  | cons head rest ih =>
    rcases head with ⟨v, p⟩
    simp only [bflowCharge, bflowPrice, ih, Int.sub_mul, Int.add_mul]
    unfold bflowIncident
    by_cases src : row.1.source = v <;> by_cases dst : row.1.target = v <;>
      simp [src, dst, Int.mul_neg] <;> omega

private theorem bflow_charge_congr (prices : BFlowPrices) (a b : Nat → Int)
    (same : ∀ row ∈ prices, a row.1 = b row.1) : bflowCharge prices a = bflowCharge prices b := by
  induction prices with
  | nil => rfl
  | cons head rest ih =>
    simp only [bflowCharge, same head (List.mem_cons_self),
      ih (fun row present => same row (List.mem_cons_of_mem _ present))]

private theorem bflow_reduced_sum (prices : BFlowPrices) (flow : BFlow) :
    (flow.map fun row => bflowReduced prices row.1 * row.2).sum =
      bflowCost flow + bflowCharge prices (bflowNet flow) := by
  induction flow with
  | nil =>
    simp only [List.map_nil, List.sum_nil, bflowCost]
    induction prices with
    | nil => rfl
    | cons head rest ih => simpa [bflowCharge, bflowNet] using ih
  | cons head rest ih =>
    have split : bflowNet (head :: rest) = fun v => bflowIncident head v + bflowNet rest v := by
      funext v
      rfl
    simp only [bflowCost, List.map_cons, List.sum_cons, split, bflow_charge_add, bflow_charge_incident]
    rw [ih]
    simp only [bflowCost, bflowReduced, Int.sub_mul, Int.add_mul]
    omega

private theorem bflow_each_floor (prices : BFlowPrices) (flow : BFlow)
    (within : ∀ row ∈ flow, row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper) :
    ((flow.map Prod.fst).map (bflowArcFloor prices)).sum ≤
      (flow.map fun row => bflowReduced prices row.1 * row.2).sum := by
  induction flow with
  | nil => simp
  | cons head rest ih =>
    have bounds := within head List.mem_cons_self
    have suffix := ih (fun row present => within row (List.mem_cons_of_mem _ present))
    simp only [List.map_cons, List.sum_cons]
    apply Int.add_le_add _ suffix
    dsimp only [bflowArcFloor]
    split
    · exact Int.mul_le_mul_of_nonpos_left (by omega) bounds.2
    · exact Int.mul_le_mul_of_nonneg_left bounds.1 (by omega)

theorem bflow_certified_floor (arcs : List BFlowArc) (vertices : List Nat) (balance : Nat → Int)
    (prices : BFlowPrices) (priceScope : ∀ row ∈ prices, row.1 ∈ vertices) (flow : BFlow)
    (feasible : BFlowFeasible arcs vertices balance flow) :
    bflowFloor arcs balance prices ≤ bflowCost flow := by
  obtain ⟨rowArcs, within, conservation⟩ := feasible
  have bounded := bflow_each_floor prices flow within
  rw [rowArcs, bflow_reduced_sum] at bounded
  have same := bflow_charge_congr prices (bflowNet flow) balance
    (fun row present => conservation _ (priceScope row present))
  rw [same] at bounded
  unfold bflowFloor
  omega

theorem bflow_certified_optimum (arcs : List BFlowArc) (vertices : List Nat) (balance : Nat → Int)
    (prices : BFlowPrices) (priceScope : ∀ row ∈ prices, row.1 ∈ vertices) (witness : BFlow)
    (feasible : BFlowFeasible arcs vertices balance witness) (value : Int)
    (exactCost : bflowCost witness = value) (tight : bflowFloor arcs balance prices = value) :
    (∃ flow, BFlowFeasible arcs vertices balance flow ∧ bflowCost flow = value) ∧
      (∀ flow, BFlowFeasible arcs vertices balance flow → value ≤ bflowCost flow) := by
  refine ⟨⟨witness, feasible, exactCost⟩, ?_⟩
  intro flow accepted
  rw [← tight]
  exact bflow_certified_floor arcs vertices balance prices priceScope flow accepted
