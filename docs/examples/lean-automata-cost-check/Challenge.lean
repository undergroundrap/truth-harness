import AutomataCostModel

open AutomataCost WeightedPathCertificate

variable {L : Type u} {R : Type v} {S : Type w}

-- Reference statements only. These placeholders are not candidate proofs.
theorem word_walk_cost_iff (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (start finish : L × R) (weight : Nat) :
    Walk (edge left right fee) start finish weight ↔
      ∃ word, ends left right start word = finish ∧ cost left right fee start word = weight := by
  sorry

theorem least_cost_distinguishing_word (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (start : L × R) (acceptL : L → Bool) (acceptR : R → Bool)
    (label : (L × R) → Option Nat) (rank : (L × R) → Nat)
    (sourceZero : label start = some 0) (edgeBound : EdgeBound (edge left right fee) label)
    (predecessor : ∀ q n, label q = some n → q = start ∨
      ∃ p, TightPredecessor (edge left right fee) label p q n ∧ rank p < rank q)
    (chosen : L × R) (least : Nat) (chosenDisagrees : disagrees acceptL acceptR chosen)
    (chosenLabel : label chosen = some least)
    (minimalLabel : ∀ q d, disagrees acceptL acceptR q → label q = some d → least ≤ d) :
    (∃ word, disagrees acceptL acceptR (ends left right start word) ∧
      cost left right fee start word = least) ∧
    ∀ word, disagrees acceptL acceptR (ends left right start word) →
      least ≤ cost left right fee start word := by
  sorry

theorem no_distinguishing_word_of_unreachable_mismatches (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (start : L × R) (acceptL : L → Bool) (acceptR : R → Bool)
    (label : (L × R) → Option Nat) (rank : (L × R) → Nat)
    (sourceZero : label start = some 0) (edgeBound : EdgeBound (edge left right fee) label)
    (predecessor : ∀ q n, label q = some n → q = start ∨
      ∃ p, TightPredecessor (edge left right fee) label p q n ∧ rank p < rank q)
    (unreachable : ∀ q, disagrees acceptL acceptR q → label q = none) :
    ∀ word, ¬ disagrees acceptL acceptR (ends left right start word) := by
  sorry
