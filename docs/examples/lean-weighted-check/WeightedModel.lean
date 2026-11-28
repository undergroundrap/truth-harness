namespace WeightedPathCertificate

/-- A finite directed walk indexed by its total cost, including zero-cost edges. -/
inductive Walk {Vertex : Type u} (edge : Vertex → Vertex → Nat → Prop) (source : Vertex) :
    Vertex → Nat → Prop where
  | empty : Walk edge source source 0
  | extend {u v : Vertex} {cost weight : Nat} :
      Walk edge source u cost → edge u v weight → Walk edge source v (cost + weight)

def EdgeBound {Vertex : Type u} (edge : Vertex → Vertex → Nat → Prop)
    (label : Vertex → Option Nat) : Prop :=
  ∀ u v w d, edge u v w → label u = some d → ∃ n, label v = some n ∧ n ≤ d + w

def TightPredecessor {Vertex : Type u} (edge : Vertex → Vertex → Nat → Prop)
    (label : Vertex → Option Nat) (u v : Vertex) (n : Nat) : Prop :=
  ∃ d w, edge u v w ∧ label u = some d ∧ n = d + w

end WeightedPathCertificate
