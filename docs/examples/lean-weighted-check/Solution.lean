import WeightedModel

open WeightedPathCertificate

private theorem walk_from_ranked_label {Vertex : Type u} {edge : Vertex → Vertex → Nat → Prop}
    {source : Vertex} {label : Vertex → Option Nat} {rank : Vertex → Nat}
    (sourceZero : label source = some 0)
    (predecessor : ∀ v n, label v = some n → v = source ∨
      ∃ u, TightPredecessor edge label u v n ∧ rank u < rank v)
    {v : Vertex} {n : Nat} (labeled : label v = some n) : Walk edge source v n := by
  have byRank : ∀ r v n, rank v = r → label v = some n → Walk edge source v n := by
    intro r
    induction r using Nat.strongRecOn with
    | ind r ih =>
      intro v n atRank labeled
      rcases predecessor v n labeled with atSource | ⟨u, ⟨d, w, next, previous, tight⟩, lower⟩
      · subst v
        have zero : n = 0 := Option.some.inj (labeled.symm.trans sourceZero)
        subst n
        exact .empty
      · rw [atRank] at lower
        subst n
        exact .extend (ih (rank u) lower u d rfl previous) next
  exact byRank (rank v) v n rfl labeled

private theorem label_bounded_by_walk {Vertex : Type u} {edge : Vertex → Vertex → Nat → Prop}
    {source : Vertex} {label : Vertex → Option Nat}
    (sourceZero : label source = some 0) (edgeBound : EdgeBound edge label)
    {v : Vertex} {cost : Nat} (walk : Walk edge source v cost) :
    ∃ n, label v = some n ∧ n ≤ cost := by
  induction walk with
  | empty => exact ⟨0, sourceZero, Nat.le_refl 0⟩
  | extend _ next ih =>
    obtain ⟨d, labeled, bound⟩ := ih
    obtain ⟨n, nextLabel, nextBound⟩ := edgeBound _ _ _ d next labeled
    exact ⟨n, nextLabel, Nat.le_trans nextBound (Nat.add_le_add_right bound _)⟩

theorem weighted_path_certificate_sound {Vertex : Type u} (edge : Vertex → Vertex → Nat → Prop)
    (source : Vertex) (label : Vertex → Option Nat) (rank : Vertex → Nat)
    (sourceZero : label source = some 0)
    (edgeBound : EdgeBound edge label)
    (predecessor : ∀ v n, label v = some n → v = source ∨
      ∃ u, TightPredecessor edge label u v n ∧ rank u < rank v) :
    ∀ v, match label v with
      | none => ∀ cost, ¬ Walk edge source v cost
      | some n => Walk edge source v n ∧ ∀ cost, Walk edge source v cost → n ≤ cost := by
  intro v
  cases actual : label v with
  | none =>
    intro cost walk
    obtain ⟨_, labeled, _⟩ := label_bounded_by_walk sourceZero edgeBound walk
    have impossible := actual.symm.trans labeled
    cases impossible
  | some n =>
    refine ⟨walk_from_ranked_label sourceZero predecessor actual, ?_⟩
    intro cost walk
    obtain ⟨m, labeled, bound⟩ := label_bounded_by_walk sourceZero edgeBound walk
    have same := Option.some.inj (actual.symm.trans labeled)
    exact same ▸ bound

private def detachedCycle (u v : Option Bool) (w : Nat) : Prop :=
  w = 0 ∧ ((u = some false ∧ v = some true) ∨ (u = some true ∧ v = some false))

private theorem detached_walk_ends_at_source {v : Option Bool} {cost : Nat}
    (walk : Walk detachedCycle none v cost) : v = none := by
  induction walk with
  | empty => rfl
  | extend _ next ih =>
    rw [ih] at next
    rcases next.2 with ⟨impossible, _⟩ | ⟨impossible, _⟩ <;> cases impossible

theorem unranked_zero_cycle_counterexample :
    ∃ (edge : Option Bool → Option Bool → Nat → Prop) (label : Option Bool → Option Nat),
      edge (some false) (some true) 0 ∧ edge (some true) (some false) 0 ∧
      label none = some 0 ∧ EdgeBound edge label ∧
      (∀ v n, label v = some n → v = none ∨ ∃ u, TightPredecessor edge label u v n) ∧
      label (some false) = some 0 ∧ ∀ cost, ¬ Walk edge none (some false) cost := by
  refine ⟨detachedCycle, fun _ => some 0, ⟨rfl, Or.inl ⟨rfl, rfl⟩⟩, ⟨rfl, Or.inr ⟨rfl, rfl⟩⟩,
    rfl, ?_, ?_, rfl, ?_⟩
  · intro _ _ _ _ _ _
    exact ⟨0, rfl, Nat.zero_le _⟩
  · intro v n labeled
    have zero : n = 0 := (Option.some.inj labeled).symm
    subst n
    cases v with
    | none => exact Or.inl rfl
    | some b =>
      cases b
      · exact Or.inr ⟨some true, 0, 0, ⟨rfl, Or.inr ⟨rfl, rfl⟩⟩, rfl, rfl⟩
      · exact Or.inr ⟨some false, 0, 0, ⟨rfl, Or.inl ⟨rfl, rfl⟩⟩, rfl, rfl⟩
  · intro cost walk
    have impossible := detached_walk_ends_at_source walk
    cases impossible

private def attachedCycle (u v : Option Bool) (w : Nat) : Prop :=
  detachedCycle u v w ∨ (u = none ∧ v = some false ∧ w = 0)

private def attachedRank : Option Bool → Nat
  | none => 0
  | some false => 1
  | some true => 2

theorem reachable_zero_cycle_certified :
    ∃ edge : Option Bool → Option Bool → Nat → Prop,
      edge none (some false) 0 ∧ edge (some false) (some true) 0 ∧ edge (some true) (some false) 0 ∧
      ∀ v, Walk edge none v 0 ∧ ∀ cost, Walk edge none v cost → 0 ≤ cost := by
  refine ⟨attachedCycle, Or.inr ⟨rfl, rfl, rfl⟩, Or.inl ⟨rfl, Or.inl ⟨rfl, rfl⟩⟩,
    Or.inl ⟨rfl, Or.inr ⟨rfl, rfl⟩⟩, ?_⟩
  have edges : EdgeBound attachedCycle (fun _ => some 0) := by
    intro _ _ _ _ _ _
    exact ⟨0, rfl, Nat.zero_le _⟩
  apply weighted_path_certificate_sound attachedCycle none (fun _ => some 0) attachedRank rfl edges
  intro v n labeled
  have zero : n = 0 := (Option.some.inj labeled).symm
  subst n
  cases v with
  | none => exact Or.inl rfl
  | some b =>
    cases b
    · exact Or.inr ⟨none, ⟨0, 0, Or.inr ⟨rfl, rfl, rfl⟩, rfl, rfl⟩, by decide⟩
    · exact Or.inr ⟨some false, ⟨0, 0, Or.inl ⟨rfl, Or.inl ⟨rfl, rfl⟩⟩, rfl, rfl⟩, by decide⟩
