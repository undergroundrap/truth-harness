import AssignmentModel

open ExactAssignment

private theorem permMapSum {α : Type} (f : α → Int) {xs ys : List α} (p : xs.Perm ys) :
    (xs.map f).sum = (ys.map f).sum := by
  induction p with
  | nil => rfl
  | cons x _ ih => simp only [List.map_cons, List.sum_cons, ih]
  | swap x y tail => simp only [List.map_cons, List.sum_cons, Int.add_left_comm (f x) (f y)]
  | trans _ _ h₁ h₂ => exact h₁.trans h₂

private theorem sumMapLe {α : Type} (xs : List α) (f g : α → Int)
    (le : ∀ x ∈ xs, f x ≤ g x) : (xs.map f).sum ≤ (xs.map g).sum := by
  induction xs with
  | nil => exact Int.le_refl _
  | cons x xs ih =>
    simp only [List.map_cons, List.sum_cons]
    exact Int.add_le_add (le x (List.mem_cons_self ..))
      (ih (fun y hy => le y (List.mem_cons_of_mem x hy)))

private theorem regroup (a b c d : Int) : (a + b) + (c + d) = (a + c) + (b + d) := by
  rw [Int.add_assoc a b (c + d), Int.add_left_comm b c d, ← Int.add_assoc a c (b + d)]

private theorem sumEdgePotentials (chosen : List Edge) (u v : Nat → Int) :
    (chosen.map (fun e => u e.row + v e.column)).sum =
    (chosen.map (fun e => u e.row)).sum + (chosen.map (fun e => v e.column)).sum := by
  induction chosen with
  | nil => rfl
  | cons e tail ih =>
    simp only [List.map_cons, List.sum_cons, ih]
    exact regroup _ _ _ _

private theorem potentialSum_eq {rows columns : List Nat} {allowed : Edge → Prop}
    {chosen : List Edge} (u v : Nat → Int) (h : Feasible rows columns allowed chosen) :
    (chosen.map (fun e => u e.row + v e.column)).sum = dualValue rows columns u v := by
  calc
    _ = (chosen.map (fun e => u e.row)).sum + (chosen.map (fun e => v e.column)).sum :=
      sumEdgePotentials chosen u v
    _ = dualValue rows columns u v := by
      have hrow := permMapSum u h.1
      have hcol := permMapSum v h.2.1
      simp only [dualValue, List.map_map, Function.comp_def] at hrow hcol ⊢
      rw [hrow, hcol]

theorem assignment_potentials_lower_bound (rows columns : List Nat) (allowed : Edge → Prop)
    (u v : Nat → Int) (chosen : List Edge)
    (feasible : Feasible rows columns allowed chosen)
    (dual : DualFeasible allowed u v) :
    dualValue rows columns u v ≤ totalCost chosen := by
  rw [← potentialSum_eq u v feasible]
  exact sumMapLe chosen (fun e => u e.row + v e.column) Edge.cost
    (fun e he => dual e (feasible.2.2 e he))

theorem assignment_tight_certificate_sound (rows columns : List Nat) (allowed : Edge → Prop)
    (u v : Nat → Int) (chosen : List Edge)
    (feasible : Feasible rows columns allowed chosen)
    (dual : DualFeasible allowed u v)
    (tight : ∀ e ∈ chosen, u e.row + v e.column = e.cost) :
    totalCost chosen = dualValue rows columns u v ∧
      ∀ alternative, Feasible rows columns allowed alternative → totalCost chosen ≤ totalCost alternative := by
  have upper : totalCost chosen ≤ dualValue rows columns u v := by
    rw [← potentialSum_eq u v feasible]
    exact sumMapLe chosen Edge.cost (fun e => u e.row + v e.column) (fun e he => by
      rw [tight e he]
      exact Int.le_refl _)
  have optimum := Int.le_antisymm upper
    (assignment_potentials_lower_bound rows columns allowed u v chosen feasible dual)
  refine ⟨optimum, ?_⟩
  intro alternative h
  rw [optimum]
  exact assignment_potentials_lower_bound rows columns allowed u v alternative h dual
