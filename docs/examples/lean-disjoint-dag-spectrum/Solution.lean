import Std

def dagFirstCollision (left right : List Nat) : Option Nat :=
  left.find? fun vertex => right.contains vertex

def dagCollisionKeys (pairs : List (List Nat × List Nat × Int)) (cost : Int) : List (Option Nat) :=
  (pairs.filter fun pair => pair.2.2 == cost).map fun pair => dagFirstCollision pair.1 pair.2.1

private theorem dag_sum_map_add (first second : Nat → Nat) (vertices : List Nat) :
    (vertices.map fun v => first v + second v).sum =
      (vertices.map first).sum + (vertices.map second).sum := by
  induction vertices with
  | nil => simp
  | cons vertex rest ih =>
    simp only [List.map_cons, List.sum_cons, ih]
    omega

private theorem dag_class_indicator (vertices : List Nat) (unique : vertices.Nodup) (key : Nat) :
    (vertices.map fun v => if key = v then 1 else 0).sum = if key ∈ vertices then 1 else 0 := by
  induction vertices with
  | nil => simp
  | cons vertex rest ih =>
    obtain ⟨absent, tailUnique⟩ := List.nodup_cons.mp unique
    by_cases equal : key = vertex
    · subst key
      simp [absent, ih tailUnique]
    · simp [equal, ih tailUnique]

private theorem dag_sum_map_zero (vertices : List Nat) :
    (vertices.map fun _ => (0 : Nat)).sum = 0 := by
  induction vertices with
  | nil => rfl
  | cons vertex rest ih => simp [ih]

private theorem dag_count_classes (keys : List (Option Nat)) (vertices : List Nat) (unique : vertices.Nodup)
    (covers : ∀ vertex, some vertex ∈ keys → vertex ∈ vertices) :
    keys.length = keys.count none + (vertices.map fun vertex => keys.count (some vertex)).sum := by
  induction keys with
  | nil => simp [dag_sum_map_zero]
  | cons key rest previous =>
    have tail := previous (fun vertex found => covers vertex (List.mem_cons_of_mem _ found))
    cases key with
    | none =>
      simp
      omega
    | some head =>
      have included := covers head List.mem_cons_self
      have bumped : (vertices.map fun v => (some head :: rest).count (some v)).sum =
          (vertices.map fun v => rest.count (some v)).sum + 1 := by
        simp only [List.count_cons, beq_iff_eq, Option.some.injEq]
        rw [dag_sum_map_add, dag_class_indicator vertices unique head]
        simp [included]
      have without : (some head :: rest).count none = rest.count none := by
        simp
      rw [List.length_cons, bumped, without]
      omega

private theorem dag_first_collision_absent_iff (left right : List Nat) :
    dagFirstCollision left right = none ↔ ∀ vertex, vertex ∈ left → vertex ∉ right := by
  simp [dagFirstCollision, List.find?_eq_none]

private theorem dag_first_collision_prefix (left right : List Nat) (vertex : Nat)
    (found : dagFirstCollision left right = some vertex) :
    vertex ∈ right ∧
      ∃ earlier later, left = earlier ++ vertex :: later ∧
        ∀ candidate, candidate ∈ earlier → candidate ∉ right := by
  obtain ⟨member, earlier, later, split, prior⟩ := List.find?_eq_some_iff_append.mp found
  exact ⟨by simpa using member, earlier, later, split,
    fun candidate present => by simpa using prior candidate present⟩

theorem dag_first_collision_classification (left right : List Nat) :
    (dagFirstCollision left right = none ↔ ∀ vertex, vertex ∈ left → vertex ∉ right) ∧
    (∀ vertex, dagFirstCollision left right = some vertex →
      vertex ∈ right ∧ ∃ earlier later, left = earlier ++ vertex :: later ∧
        ∀ candidate, candidate ∈ earlier → candidate ∉ right) := by
  exact ⟨dag_first_collision_absent_iff left right, dag_first_collision_prefix left right⟩

theorem dag_collision_coefficient_partition
    (pairs : List (List Nat × List Nat × Int)) (cost : Int) (vertices : List Nat)
    (unique : vertices.Nodup)
    (covers : ∀ vertex, some vertex ∈ dagCollisionKeys pairs cost → vertex ∈ vertices) :
    (dagCollisionKeys pairs cost).length =
      (dagCollisionKeys pairs cost).count none +
        (vertices.map fun vertex => (dagCollisionKeys pairs cost).count (some vertex)).sum := by
  exact dag_count_classes (dagCollisionKeys pairs cost) vertices unique covers

theorem dag_first_collision_glue
    (leftEarlier rightEarlier leftLater rightLater : List Nat) (vertex : Nat)
    (before : ∀ v, v ∈ leftEarlier → v < vertex)
    (after : ∀ v, v ∈ rightLater → vertex < v)
    (disjoint : ∀ v, v ∈ leftEarlier → v ∉ rightEarlier) :
    dagFirstCollision (leftEarlier ++ vertex :: leftLater)
      (rightEarlier ++ vertex :: rightLater) = some vertex := by
  apply List.find?_eq_some_iff_append.mpr
  refine ⟨by simp, leftEarlier, leftLater, rfl, ?_⟩
  intro candidate present
  have earlier := before candidate present
  have differs := Nat.ne_of_lt earlier
  have absent : candidate ∉ rightLater := by
    intro appears
    exact Nat.lt_asymm earlier (after candidate appears)
  simp [disjoint candidate present, differs, absent]

private theorem dag_shift_count (shift : Int) (values : List Int) (cost : Int) :
    (values.map (shift + ·)).count cost = values.count (cost - shift) := by
  induction values with
  | nil => simp
  | cons value rest ih =>
    have shifted : shift + value = cost ↔ value = cost - shift := by omega
    simp [List.count_cons, beq_iff_eq, ih, shifted]

theorem dag_cost_count_convolution (first second : List Int) (cost : Int) :
    (first.flatMap fun x => second.map (x + ·)).count cost =
      (first.map fun x => second.count (cost - x)).sum := by
  induction first with
  | nil => simp
  | cons value rest ih =>
    simp [List.count_append, dag_shift_count, ih]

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
  induction walk with
  | stop vertex => simp [dagReducedCost, dagOriginalCost]
  | hop source next edgeCost tail previous =>
    simp only [dagReducedCost, dagOriginalCost, previous]
    omega

private theorem dag_kept_count (values : List Int) (cap target : Int) (kept : target ≤ cap) :
    (values.filter fun cost => decide (cost ≤ cap)).count target = values.count target := by
  induction values with
  | nil => simp
  | cons value rest previous =>
    by_cases okay : value ≤ cap
    · simp [okay, List.count_cons, previous]
    · have differs : value ≠ target := by omega
      simp [okay, differs, previous]

private theorem dag_negative_count_zero (values : List Int) (target : Int)
    (nonnegative : ∀ value, value ∈ values → 0 ≤ value) (negative : target < 0) :
    values.count target = 0 := by
  induction values with
  | nil => simp
  | cons value rest previous =>
    have head := nonnegative value List.mem_cons_self
    have differs : value ≠ target := by omega
    have tail := previous (fun item member => nonnegative item (List.mem_cons_of_mem _ member))
    simp [differs, tail]

theorem dag_cost_cap_convolution (first second : List Int) (cap target : Int)
    (firstNonnegative : ∀ value, value ∈ first → 0 ≤ value)
    (secondNonnegative : ∀ value, value ∈ second → 0 ≤ value) (kept : target ≤ cap) :
    ((first.filter fun value => decide (value ≤ cap)).flatMap fun x =>
      (second.filter fun value => decide (value ≤ cap)).map (x + ·)).count target =
      (first.flatMap fun x => second.map (x + ·)).count target := by
  simp only [dag_cost_count_convolution]
  induction first with
  | nil => simp
  | cons value rest previous =>
    have head := firstNonnegative value List.mem_cons_self
    have tail := previous (fun item member => firstNonnegative item (List.mem_cons_of_mem _ member))
    by_cases okay : value ≤ cap
    · have secondKept : target - value ≤ cap := by omega
      simp [okay, tail, dag_kept_count second cap (target - value) secondKept]
    · have missing : target - value < 0 := by omega
      simp [okay, tail, dag_negative_count_zero second (target - value) secondNonnegative missing]

theorem dag_rejected_deletion_stays_rejected {Edge Family : Type}
    (valid : Family → Prop) (uses : Family → Edge → Prop)
    (earlier later : Edge → Prop) (selected : Edge)
    (shrunk : ∀ edge, later edge → earlier edge)
    (rejected : ¬∃ family, valid family ∧
      ∀ edge, uses family edge → earlier edge ∧ edge ≠ selected)
    (family : Family) (admissible : valid family)
    (fits : ∀ edge, uses family edge → later edge) :
    uses family selected := by
  apply Classical.byContradiction
  intro absent
  apply rejected
  refine ⟨family, admissible, ?_⟩
  intro edge used
  refine ⟨shrunk edge (fits edge used), ?_⟩
  intro same
  exact absent (same ▸ used)
