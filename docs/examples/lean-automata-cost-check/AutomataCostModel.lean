import WeightedModel

namespace AutomataCost

variable {L : Type u} {R : Type v} {S : Type w}

def step (left : L → S → L) (right : R → S → R) (q : L × R) (a : S) : L × R :=
  (left q.1 a, right q.2 a)

def edge (left : L → S → L) (right : R → S → R) (fee : (L × R) → S → Nat)
    (q r : L × R) (weight : Nat) : Prop :=
  ∃ a, step left right q a = r ∧ fee q a = weight

def ends (left : L → S → L) (right : R → S → R) (start : L × R) (word : List S) :
    L × R :=
  (word.foldl left start.1, word.foldl right start.2)

def advance (left : L → S → L) (right : R → S → R) (fee : (L × R) → S → Nat)
    (acc : (L × R) × Nat) (a : S) : (L × R) × Nat :=
  (step left right acc.1 a, acc.2 + fee acc.1 a)

def cost (left : L → S → L) (right : R → S → R) (fee : (L × R) → S → Nat)
    (start : L × R) (word : List S) : Nat :=
  (word.foldl (advance left right fee) (start, 0)).2

def disagrees (acceptL : L → Bool) (acceptR : R → Bool) (q : L × R) : Prop :=
  acceptL q.1 ≠ acceptR q.2

end AutomataCost
