import Weighted

namespace WeightedClosure

variable {S A : Type} [DecidableEq S]

def hasLabel (rows : List (S × Nat)) (state : S) (bound : Nat) : Bool :=
  rows.any (fun row => decide (row.1 = state ∧ row.2 ≤ bound))

def checkCoverage (next : S → A → Option S) (cost : A → Nat) (actions : List A)
    (budget : Nat) (rows : List (S × Nat)) : Bool :=
  rows.all fun (s, label) =>
    actions.all fun a =>
      if label + cost a ≤ budget then
        match next s a with
        | none => true
        | some t => hasLabel rows t (label + cost a)
      else true

def checkSafe (goal : S → Bool) (rows : List (S × Nat)) : Bool :=
  rows.all (fun row => !goal row.1)

theorem coverage_sound {next : S → A → Option S} {cost : A → Nat} {actions : List A}
    {budget : Nat} {rows : List (S × Nat)} (allActions : ∀ a, a ∈ actions)
    (checked : checkCoverage next cost actions budget rows = true) :
    Closed (fun s a t => next s a = some t) cost budget (fun s l => (s,l) ∈ rows) := by
  intro s label a t member transition affordable
  have row := List.all_eq_true.mp checked (s,label) member
  have action := List.all_eq_true.mp row a (allActions a)
  have hit : hasLabel rows t (label + cost a) = true := by
    simpa [affordable, transition] using action
  obtain ⟨⟨state, successor⟩, entry, equal⟩ := List.any_eq_true.mp hit
  obtain ⟨rfl, bound⟩ := of_decide_eq_true equal
  exact ⟨successor, entry, bound⟩

omit [DecidableEq S] in
theorem safe_sound {goal : S → Bool} {rows : List (S × Nat)}
    (checked : checkSafe goal rows = true) :
    ∀ s l, (s,l) ∈ rows → ¬ goal s = true := by
  intro s l member
  simpa using List.all_eq_true.mp checked (s,l) member

end WeightedClosure
