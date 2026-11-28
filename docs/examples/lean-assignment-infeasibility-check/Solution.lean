import AssignmentModel

open ExactAssignment

private theorem removeOne (a : Nat) {ys : List Nat} (hit : a ∈ ys) :
    ∃ zs : List Nat, ys.length = zs.length + 1 ∧ ∀ b, b ≠ a → b ∈ ys → b ∈ zs := by
  induction ys with
  | nil => exact False.elim (List.not_mem_nil hit)
  | cons x xs ih =>
    rcases List.mem_cons.mp hit with same | tail
    · refine ⟨xs, rfl, ?_⟩
      intro b different h
      rcases List.mem_cons.mp h with equal | member
      · exact False.elim (different (equal.trans same.symm))
      · exact member
    · obtain ⟨zs, hlen, keep⟩ := ih tail
      refine ⟨x :: zs, ?_, ?_⟩
      · simp only [List.length_cons, hlen]
      · intro b different h
        exact (List.mem_cons.mp h).elim
          (fun eq => List.mem_cons.mpr (Or.inl eq))
          (fun htail => List.mem_cons_of_mem x (keep b different htail))

private theorem lengthLeOfSubset (xs ys : List Nat) (nd : xs.Nodup)
    (within : ∀ a ∈ xs, a ∈ ys) : xs.length ≤ ys.length := by
  induction xs generalizing ys with
  | nil => exact Nat.zero_le _
  | cons x xs ih =>
    obtain ⟨fresh, tailNodup⟩ := List.nodup_cons.mp nd
    obtain ⟨zs, hlen, keep⟩ := removeOne x (within x List.mem_cons_self)
    have hle := ih zs tailNodup (fun b hb =>
      keep b (fun eq => fresh (eq ▸ hb)) (within b (List.mem_cons_of_mem x hb)))
    rw [hlen]
    exact Nat.succ_le_succ hle

private theorem swapNodup {α : Type} {a b : α} {xs : List α}
    (h : (a :: b :: xs).Nodup) : (b :: a :: xs).Nodup := by
  obtain ⟨ha, hrest⟩ := List.nodup_cons.mp h
  obtain ⟨hb, ht⟩ := List.nodup_cons.mp hrest
  have aFresh : a ∉ xs := fun hx => ha (List.mem_cons_of_mem b hx)
  refine List.nodup_cons.mpr ⟨?_, List.nodup_cons.mpr ⟨aFresh, ht⟩⟩
  intro hx
  exact (List.mem_cons.mp hx).elim
    (fun eq => ha (List.mem_cons.mpr (Or.inl eq.symm))) hb

private theorem permNodup {α : Type} {xs ys : List α} (p : xs.Perm ys)
    (h : ys.Nodup) : xs.Nodup := by
  induction p with
  | nil => exact h
  | cons a p ih =>
    obtain ⟨fresh, tail⟩ := List.nodup_cons.mp h
    exact List.nodup_cons.mpr ⟨fun hx => fresh (p.mem_iff.mp hx), ih tail⟩
  | swap a b xs => exact swapNodup h
  | trans p q ihp ihq => exact ihp (ihq h)

private theorem memImage {α β : Type} (f : α → β) {xs : List α} {x : α} (h : x ∈ xs) :
    f x ∈ xs.map f := by
  induction xs with
  | nil => exact False.elim (List.not_mem_nil h)
  | cons a xs ih =>
    simp only [List.map_cons, List.mem_cons]
    exact (List.mem_cons.mp h).elim (fun eq => Or.inl (congrArg f eq)) (fun hx => Or.inr (ih hx))

private theorem preimage {α β : Type} (f : α → β) {xs : List α} {y : β} (h : y ∈ xs.map f) :
    ∃ x ∈ xs, f x = y := by
  induction xs with
  | nil => exact False.elim (List.not_mem_nil h)
  | cons a xs ih =>
    rcases List.mem_cons.mp h with equal | htail
    · exact ⟨a, List.mem_cons_self, equal.symm⟩
    · obtain ⟨x, hx, eq⟩ := ih htail
      exact ⟨x, List.mem_cons_of_mem a hx, eq⟩

-- Keep the membership decision within the preset's axiom policy.
private def rowMember (row : Nat) : (rows : List Nat) → Decidable (row ∈ rows)
  | [] => isFalse List.not_mem_nil
  | r :: rs =>
    match Nat.decEq row r, rowMember row rs with
    | isTrue eq, _ => isTrue (List.mem_cons.mpr (Or.inl eq))
    | _, isTrue hit => isTrue (List.mem_cons_of_mem r hit)
    | isFalse ne, isFalse miss => isFalse (fun h => (List.mem_cons.mp h).elim ne miss)

theorem assignment_hall_witness_sound (rows columns : List Nat) (allowed : Edge → Prop)
    (selectedRows neighbors : List Nat)
    (selectedNodup : selectedRows.Nodup) (columnsNodup : columns.Nodup)
    (inside : ∀ r ∈ selectedRows, r ∈ rows)
    (covers : ∀ e, allowed e → e.row ∈ selectedRows → e.column ∈ neighbors)
    (deficient : neighbors.length < selectedRows.length) :
    ∀ chosen, ¬ Feasible rows columns allowed chosen := by
  intro chosen feasible
  let inWitness : Edge → Bool := fun e => @decide _ (rowMember e.row selectedRows)
  let restricted := chosen.filter inWitness
  have rowCover : ∀ r ∈ selectedRows, r ∈ restricted.map Edge.row := by
    intro r hr
    obtain ⟨e, he, hrow⟩ := preimage Edge.row (feasible.1.mem_iff.mpr (inside r hr))
    have relevant : e.row ∈ selectedRows := hrow.symm ▸ hr
    have hkeep : e ∈ restricted :=
      List.mem_filter.mpr ⟨he, @decide_eq_true _ (rowMember e.row selectedRows) relevant⟩
    rw [← hrow]
    exact memImage Edge.row hkeep
  have columnCover : ∀ c ∈ restricted.map Edge.column, c ∈ neighbors := by
    intro c hc
    obtain ⟨e, he, eq⟩ := preimage Edge.column hc
    obtain ⟨hchosen, hselected⟩ := List.mem_filter.mp he
    rw [← eq]
    exact covers e (feasible.2.2 e hchosen) (@of_decide_eq_true _ (rowMember e.row selectedRows) hselected)
  have sub : restricted.Sublist chosen := List.filter_sublist
  have uniqueColumns : (restricted.map Edge.column).Nodup :=
    List.Nodup.sublist (sub.map Edge.column) (permNodup feasible.2.1 columnsNodup)
  have lower := lengthLeOfSubset selectedRows (restricted.map Edge.row) selectedNodup rowCover
  have upper := lengthLeOfSubset (restricted.map Edge.column) neighbors uniqueColumns columnCover
  rw [List.length_map] at lower upper
  exact Nat.not_le_of_lt deficient (Nat.le_trans lower upper)
