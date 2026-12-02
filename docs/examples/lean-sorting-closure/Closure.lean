namespace SortingClosure

/-- Execute a concrete action sequence in order. -/
def walk {S A : Type} (step : S → A → S) (start : S) (moves : List A) : S :=
  moves.foldl step start

theorem walk_mem {S A : Type} (step : S → A → S)
    (legal : A → Prop) (layer : Nat → S → Prop) (budget : Nat)
    (closed : ∀ d < budget, ∀ s a, layer d s → legal a → layer (d + 1) (step s a))
    (moves : List A) (allLegal : ∀ a ∈ moves, legal a) (d : Nat) (s : S)
    (member : layer d s) (bound : d + moves.length ≤ budget) :
    layer (d + moves.length) (walk step s moves) := by
  induction moves generalizing d s with
  | nil => simpa [walk] using member
  | cons a rest ih =>
    have atNext := closed d (by simp at bound; omega) s a member
      (allLegal a (by simp))
    have tailLegal : ∀ b ∈ rest, legal b := fun b h => allLegal b (by simp [h])
    have tailBound : d + 1 + rest.length ≤ budget := by simp at bound; omega
    have depth : d + 1 + rest.length = d + (a :: rest).length := by simp; omega
    rw [← depth]
    exact ih tailLegal (d + 1) (step s a) atNext tailBound

/-- A successor-closed prefix of layers with no goal excludes every legal walk
    up to and including its budget. The layers may contain extra states. -/
theorem excludes {S A : Type} (step : S → A → S) (legal : A → Prop)
    (layer : Nat → S → Prop) (goal : S → Prop) (budget : Nat) (start : S)
    (seed : layer 0 start)
    (closed : ∀ d < budget, ∀ s a, layer d s → legal a → layer (d + 1) (step s a))
    (safe : ∀ d ≤ budget, ∀ s, layer d s → ¬ goal s)
    (moves : List A) (allLegal : ∀ a ∈ moves, legal a) (bound : moves.length ≤ budget) :
    ¬ goal (walk step start moves) := by
  apply safe moves.length bound
  simpa using walk_mem step legal layer budget closed moves allLegal 0 start seed
    (by simpa using bound)

end SortingClosure
