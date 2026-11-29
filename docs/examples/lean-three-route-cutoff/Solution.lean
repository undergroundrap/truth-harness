import Std

structure RouteSplit (meeting : Nat) where
  beforeVertices : List Nat
  visitsMeeting : Bool
  afterVertices : List Nat
  earlier : ∀ vertex, vertex ∈ beforeVertices → vertex < meeting
  later : ∀ vertex, vertex ∈ afterVertices → meeting < vertex

def joinRoute {meeting : Nat} (parts : RouteSplit meeting) : List Nat :=
  parts.beforeVertices ++ (if parts.visitsMeeting then [meeting] else []) ++ parts.afterVertices

def collides (a b c : Bool) : Bool :=
  (a && b) || (a && c) || (b && c)

def routeMask (a b c : Bool) : Nat :=
  (if a then 1 else 0) + (if b then 2 else 0) + (if c then 4 else 0)

def firstRouteEvent (scan left middle right : List Nat) : Option (Nat × Nat) :=
  (scan.find? fun v => collides (left.contains v) (middle.contains v) (right.contains v)).map fun v =>
    (v, routeMask (left.contains v) (middle.contains v) (right.contains v))

def termTotal (term : Int × Int × Int) : Int :=
  term.1 + term.2.1 + term.2.2

def stageAdmissible (cap : Int) (term : Int × Int × Int) : Bool :=
  decide (term.1 ≤ cap ∧ term.2.1 ≤ cap ∧ term.2.2 ≤ cap ∧ term.1 + term.2.1 ≤ cap)

private theorem joined_earlier {meeting vertex : Nat} (route : RouteSplit meeting)
    (before : vertex < meeting) : (joinRoute route).contains vertex = route.beforeVertices.contains vertex := by
  have ne : vertex ≠ meeting := Nat.ne_of_lt before
  have after : vertex ∉ route.afterVertices := fun mem => Nat.lt_asymm before (route.later vertex mem)
  cases hit : route.visitsMeeting <;> simp [joinRoute, hit, ne, after]

private theorem joined_meeting {meeting : Nat} (route : RouteSplit meeting) :
    (joinRoute route).contains meeting = route.visitsMeeting := by
  have prefixAbsent : meeting ∉ route.beforeVertices := fun mem => Nat.lt_irrefl _ (route.earlier meeting mem)
  have suffixAbsent : meeting ∉ route.afterVertices := fun mem => Nat.lt_irrefl _ (route.later meeting mem)
  cases hit : route.visitsMeeting <;> simp [joinRoute, hit, prefixAbsent, suffixAbsent]

theorem three_route_first_event_glue (meeting : Nat) (left middle right : RouteSplit meeting)
    (scanEarlier scanLater : List Nat)
    (earlier : ∀ v, v ∈ scanEarlier → v < meeting)
    (disjoint : ∀ v, v < meeting →
      collides (left.beforeVertices.contains v) (middle.beforeVertices.contains v) (right.beforeVertices.contains v) = false)
    (meets : collides left.visitsMeeting middle.visitsMeeting right.visitsMeeting = true) :
    firstRouteEvent (scanEarlier ++ meeting :: scanLater) (joinRoute left) (joinRoute middle)
      (joinRoute right) = some (meeting, routeMask left.visitsMeeting middle.visitsMeeting right.visitsMeeting) := by
  unfold firstRouteEvent
  have first : (scanEarlier ++ meeting :: scanLater).find?
      (fun v => collides ((joinRoute left).contains v) ((joinRoute middle).contains v)
        ((joinRoute right).contains v)) = some meeting := by
    apply List.find?_eq_some_iff_append.mpr
    refine ⟨?_, scanEarlier, scanLater, rfl, ?_⟩
    · simpa only [joined_meeting] using meets
    · intro v present
      have before := earlier v present
      rw [joined_earlier left before, joined_earlier middle before, joined_earlier right before]
      exact congrArg (fun occupied => !occupied) (disjoint v before)
  rw [first]
  simp only [Option.map_some, joined_meeting]

theorem three_route_staged_cutoff_exact (terms : List (Int × Int × Int)) (cap : Int)
    (nonnegative : ∀ term, term ∈ terms → 0 ≤ term.1 ∧ 0 ≤ term.2.1 ∧ 0 ≤ term.2.2) :
    ((terms.filter (stageAdmissible cap)).filter fun term => decide (termTotal term ≤ cap)) =
      terms.filter (fun term => decide (termTotal term ≤ cap)) := by
  induction terms with
  | nil => rfl
  | cons term rest previous =>
    have restNonnegative : ∀ value, value ∈ rest →
        0 ≤ value.1 ∧ 0 ≤ value.2.1 ∧ 0 ≤ value.2.2 := by
      intro value member
      exact nonnegative value (List.mem_cons_of_mem _ member)
    have each := nonnegative term List.mem_cons_self
    by_cases kept : termTotal term ≤ cap
    · have admissible : stageAdmissible cap term = true := by
        simp only [stageAdmissible, decide_eq_true_eq]
        simp only [termTotal] at kept
        obtain ⟨first, second, third⟩ := each
        omega
      simp [admissible, kept, previous restNonnegative]
    · cases admissible : stageAdmissible cap term <;> simp [admissible, kept, previous restNonnegative]
