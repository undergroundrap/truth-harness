import Std

def dagFirstCollision (left right : List Nat) : Option Nat :=
  left.find? fun vertex => right.contains vertex

def dagCollisionKeys (pairs : List (List Nat × List Nat × Int)) (cost : Int) : List (Option Nat) :=
  (pairs.filter fun pair => pair.2.2 == cost).map fun pair => dagFirstCollision pair.1 pair.2.1

theorem dag_first_collision_classification (left right : List Nat) :
    (dagFirstCollision left right = none ↔ ∀ vertex, vertex ∈ left → vertex ∉ right) ∧
    (∀ vertex, dagFirstCollision left right = some vertex →
      vertex ∈ right ∧ ∃ earlier later, left = earlier ++ vertex :: later ∧
        ∀ candidate, candidate ∈ earlier → candidate ∉ right) := by
  sorry

theorem dag_collision_coefficient_partition
    (pairs : List (List Nat × List Nat × Int)) (cost : Int) (vertices : List Nat)
    (unique : vertices.Nodup)
    (covers : ∀ vertex, some vertex ∈ dagCollisionKeys pairs cost → vertex ∈ vertices) :
    (dagCollisionKeys pairs cost).length =
      (dagCollisionKeys pairs cost).count none +
        (vertices.map fun vertex => (dagCollisionKeys pairs cost).count (some vertex)).sum := by
  sorry

theorem dag_first_collision_glue
    (leftEarlier rightEarlier leftLater rightLater : List Nat) (vertex : Nat)
    (before : ∀ v, v ∈ leftEarlier → v < vertex)
    (after : ∀ v, v ∈ rightLater → vertex < v)
    (disjoint : ∀ v, v ∈ leftEarlier → v ∉ rightEarlier) :
    dagFirstCollision (leftEarlier ++ vertex :: leftLater)
      (rightEarlier ++ vertex :: rightLater) = some vertex := by
  sorry

theorem dag_cost_count_convolution (first second : List Int) (cost : Int) :
    (first.flatMap fun x => second.map (x + ·)).count cost =
      (first.map fun x => second.count (cost - x)).sum := by
  sorry

inductive DagCostWalk : Nat → Nat → Type where
  | stop (vertex : Nat) : DagCostWalk vertex vertex
  | hop (source next : Nat) (edgeCost : Int) {target : Nat}
      (tail : DagCostWalk next target) : DagCostWalk source target

def dagOriginalCost {source target : Nat} : DagCostWalk source target → Int
  | .stop _ => 0
  | .hop _ _ edgeCost tail => edgeCost + dagOriginalCost tail

def dagReducedCost (potential : Nat → Int) {source target : Nat} : DagCostWalk source target → Int
  | .stop _ => 0
  | .hop source next edgeCost tail =>
    edgeCost + potential source - potential next + dagReducedCost potential tail

theorem dag_potential_telescopes (potential : Nat → Int) {source target : Nat} (walk : DagCostWalk source target) :
    dagReducedCost potential walk = dagOriginalCost walk + potential source - potential target := by
  sorry

theorem dag_cost_cap_convolution (first second : List Int) (cap target : Int)
    (firstNonnegative : ∀ value, value ∈ first → 0 ≤ value)
    (secondNonnegative : ∀ value, value ∈ second → 0 ≤ value) (kept : target ≤ cap) :
    ((first.filter fun value => decide (value ≤ cap)).flatMap fun x =>
      (second.filter fun value => decide (value ≤ cap)).map (x + ·)).count target =
      (first.flatMap fun x => second.map (x + ·)).count target := by
  sorry

theorem dag_rejected_deletion_stays_rejected {Edge Family : Type}
    (valid : Family → Prop) (uses : Family → Edge → Prop)
    (earlier later : Edge → Prop) (selected : Edge)
    (shrunk : ∀ edge, later edge → earlier edge)
    (rejected : ¬∃ family, valid family ∧
      ∀ edge, uses family edge → earlier edge ∧ edge ≠ selected)
    (family : Family) (admissible : valid family)
    (fits : ∀ edge, uses family edge → later edge) :
    uses family selected := by
  sorry
