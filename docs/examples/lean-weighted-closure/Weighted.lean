import Lean

namespace WeightedClosure

universe u v

variable {S : Type u} {A : Type v}

/-- A legal execution with its actual end state, even when actions are nondeterministic. -/
inductive Walk (edge : S → A → S → Prop) : S → List A → S → Prop where
  | nil (state : S) : Walk edge state [] state
  | cons {s a next moves last} :
      edge s a next → Walk edge next moves last → Walk edge s (a :: moves) last

/-- Natural costs admit zero-cost transitions. Each finite prefix costs at most its full walk. -/
def total (cost : A → Nat) : List A → Nat
  | [] => 0
  | a :: moves => cost a + total cost moves

def Closed (edge : S → A → S → Prop) (cost : A → Nat) (budget : Nat)
    (label : S → Nat → Prop) : Prop :=
  ∀ s current a next, label s current → edge s a next → current + cost a ≤ budget →
    ∃ successor, label next successor ∧ successor ≤ current + cost a

/-- The witness after each step is bounded by its actual cumulative cost.
    The inductive hypothesis carries the witness forward from that prefix. -/
theorem label_from {edge : S → A → S → Prop} {cost : A → Nat} {budget : Nat}
    {label : S → Nat → Prop} (closed : Closed edge cost budget label)
    {s moves last} (walk : Walk edge s moves last) {current spent : Nat}
    (witness : label s current) (dominates : current ≤ spent)
    (affordable : spent + total cost moves ≤ budget) :
    ∃ finalLabel, label last finalLabel ∧ finalLabel ≤ spent + total cost moves := by
  induction walk generalizing current spent with
  | nil =>
    exact ⟨current, witness, by simpa [total] using dominates⟩
  | @cons s a next moves last transition suffix ih =>
    simp only [total] at affordable ⊢
    have labelBudget : current + cost a ≤ budget := by omega
    obtain ⟨nextLabel, nextWitness, nextBound⟩ :=
      closed s current a next witness transition labelBudget
    have prefixBound : nextLabel ≤ spent + cost a := by omega
    have suffixBudget : (spent + cost a) + total cost moves ≤ budget := by omega
    simpa only [Nat.add_assoc] using ih nextWitness prefixBound suffixBudget

/-- Apply to the legal execution of any affordable prefix starting from label zero. -/
theorem label_at_prefix {edge : S → A → S → Prop} {cost : A → Nat} {budget : Nat}
    {label : S → Nat → Prop} (closed : Closed edge cost budget label)
    {start moves last} (seed : label start 0) (walk : Walk edge start moves last)
    (affordable : total cost moves ≤ budget) :
    ∃ finalLabel, label last finalLabel ∧ finalLabel ≤ total cost moves := by
  have lifted : 0 + total cost moves ≤ budget := by simpa using affordable
  simpa using label_from closed walk seed (Nat.le_refl 0) lifted

theorem excludes {edge : S → A → S → Prop} {cost : A → Nat} {budget : Nat}
    {label : S → Nat → Prop} {goal : S → Prop}
    (closed : Closed edge cost budget label)
    (safe : ∀ s l, label s l → ¬ goal s)
    {start moves last} (seed : label start 0) (walk : Walk edge start moves last)
    (affordable : total cost moves ≤ budget) : ¬ goal last := by
  obtain ⟨l, witness, _⟩ := label_at_prefix closed seed walk affordable
  exact safe last l witness

end WeightedClosure
