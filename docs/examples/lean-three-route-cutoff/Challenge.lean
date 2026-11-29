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

theorem three_route_first_event_glue (meeting : Nat) (left middle right : RouteSplit meeting)
    (scanEarlier scanLater : List Nat)
    (earlier : ∀ v, v ∈ scanEarlier → v < meeting)
    (disjoint : ∀ v, v < meeting →
      collides (left.beforeVertices.contains v) (middle.beforeVertices.contains v) (right.beforeVertices.contains v) = false)
    (meets : collides left.visitsMeeting middle.visitsMeeting right.visitsMeeting = true) :
    firstRouteEvent (scanEarlier ++ meeting :: scanLater) (joinRoute left) (joinRoute middle)
      (joinRoute right) = some (meeting, routeMask left.visitsMeeting middle.visitsMeeting right.visitsMeeting) := by
  sorry

theorem three_route_staged_cutoff_exact (terms : List (Int × Int × Int)) (cap : Int)
    (nonnegative : ∀ term, term ∈ terms → 0 ≤ term.1 ∧ 0 ≤ term.2.1 ∧ 0 ≤ term.2.2) :
    ((terms.filter (stageAdmissible cap)).filter fun term => decide (termTotal term ≤ cap)) =
      terms.filter (fun term => decide (termTotal term ≤ cap)) := by
  sorry
