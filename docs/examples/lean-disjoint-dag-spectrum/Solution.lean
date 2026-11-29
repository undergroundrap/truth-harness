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
