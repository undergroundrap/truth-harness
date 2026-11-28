namespace ExactAssignment

structure Edge where
  row : Nat
  column : Nat
  cost : Int

def Feasible (rows columns : List Nat) (allowed : Edge → Prop) (chosen : List Edge) : Prop :=
  (chosen.map Edge.row).Perm rows ∧ (chosen.map Edge.column).Perm columns ∧
    ∀ e ∈ chosen, allowed e

def DualFeasible (allowed : Edge → Prop) (u v : Nat → Int) : Prop :=
  ∀ e, allowed e → u e.row + v e.column ≤ e.cost

def totalCost (edges : List Edge) : Int := (edges.map Edge.cost).sum

def dualValue (rows columns : List Nat) (u v : Nat → Int) : Int :=
  (rows.map u).sum + (columns.map v).sum

end ExactAssignment
