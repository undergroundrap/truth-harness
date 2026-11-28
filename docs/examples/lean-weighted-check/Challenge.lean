import WeightedModel

open WeightedPathCertificate

-- Reference statements only. These placeholders are not candidate proofs.
theorem weighted_path_certificate_sound {Vertex : Type u} (edge : Vertex → Vertex → Nat → Prop)
    (source : Vertex) (label : Vertex → Option Nat) (rank : Vertex → Nat)
    (sourceZero : label source = some 0)
    (edgeBound : EdgeBound edge label)
    (predecessor : ∀ v n, label v = some n → v = source ∨
      ∃ u, TightPredecessor edge label u v n ∧ rank u < rank v) :
    ∀ v, match label v with
      | none => ∀ cost, ¬ Walk edge source v cost
      | some n => Walk edge source v n ∧ ∀ cost, Walk edge source v cost → n ≤ cost := by
  sorry

theorem unranked_zero_cycle_counterexample :
    ∃ (edge : Option Bool → Option Bool → Nat → Prop) (label : Option Bool → Option Nat),
      edge (some false) (some true) 0 ∧ edge (some true) (some false) 0 ∧
      label none = some 0 ∧ EdgeBound edge label ∧
      (∀ v n, label v = some n → v = none ∨ ∃ u, TightPredecessor edge label u v n) ∧
      label (some false) = some 0 ∧ ∀ cost, ¬ Walk edge none (some false) cost := by
  sorry

theorem reachable_zero_cycle_certified :
    ∃ edge : Option Bool → Option Bool → Nat → Prop,
      edge none (some false) 0 ∧ edge (some false) (some true) 0 ∧ edge (some true) (some false) 0 ∧
      ∀ v, Walk edge none v 0 ∧ ∀ cost, Walk edge none v cost → 0 ≤ cost := by
  sorry
