import AutomataCostModel
import WeightedSoundness

open AutomataCost WeightedPathCertificate

variable {L : Type u} {R : Type v} {S : Type w}

private theorem fold_ends (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (word : List S) (acc : (L × R) × Nat) :
    (word.foldl (advance left right fee) acc).1 = ends left right acc.1 word := by
  induction word generalizing acc with
  | nil => cases acc with | mk q c => cases q <;> rfl
  | cons a tail ih => exact ih (advance left right fee acc a)

private theorem fold_extends_walk (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (word : List S) {start q : L × R} {c : Nat}
    (walk : Walk (edge left right fee) start q c) :
    Walk (edge left right fee) start
      (word.foldl (advance left right fee) (q, c)).1
      (word.foldl (advance left right fee) (q, c)).2 := by
  induction word generalizing q c with
  | nil => exact walk
  | cons a tail ih => exact ih (Walk.extend walk ⟨a, rfl, rfl⟩)

-- Keep the proof within the existing axiom allowlist.
private theorem foldl_snoc {A : Type u} (f : A → S → A) (word : List S) (acc : A) (a : S) :
    (word ++ [a]).foldl f acc = f (word.foldl f acc) a := by
  induction word generalizing acc with
  | nil => rfl
  | cons head tail ih => exact ih (f acc head)

private theorem fold_of_walk (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) {start finish : L × R} {weight : Nat}
    (walk : Walk (edge left right fee) start finish weight) :
    ∃ word : List S, word.foldl (advance left right fee) (start, 0) = (finish, weight) := by
  induction walk with
  | empty => exact ⟨[], rfl⟩
  | extend walk next ih =>
    obtain ⟨word, h⟩ := ih
    obtain ⟨a, hend, hcost⟩ := next
    refine ⟨word ++ [a], ?_⟩
    rw [foldl_snoc, h]
    simp only [advance, hend, hcost]

theorem word_walk_cost_iff (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (start finish : L × R) (weight : Nat) :
    Walk (edge left right fee) start finish weight ↔
      ∃ word, ends left right start word = finish ∧ cost left right fee start word = weight := by
  constructor
  · intro walk
    obtain ⟨word, h⟩ := fold_of_walk left right fee walk
    exact ⟨word, (fold_ends left right fee word (start, 0)).symm.trans (congrArg Prod.fst h),
      congrArg Prod.snd h⟩
  · rintro ⟨word, hend, hcost⟩
    have walk := fold_extends_walk left right fee word (Walk.empty (edge := edge left right fee)
      (source := start))
    rw [fold_ends left right fee, hend, ← cost, hcost] at walk
    exact walk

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
  have sound := weighted_path_certificate_sound (edge left right fee) start label rank
    sourceZero edgeBound predecessor
  have h := sound chosen
  rw [chosenLabel] at h
  obtain ⟨word, hend, hcost⟩ := (word_walk_cost_iff left right fee start chosen least).mp h.1
  refine ⟨⟨word, hend ▸ chosenDisagrees, hcost⟩, ?_⟩
  intro other disagreesOther
  let q := ends left right start other
  let c := cost left right fee start other
  have walk := (word_walk_cost_iff left right fee start q c).mpr ⟨other, rfl, rfl⟩
  have hq := sound q
  cases hlabel : label q with
  | none =>
    rw [hlabel] at hq
    exact False.elim (hq c walk)
  | some d =>
    rw [hlabel] at hq
    exact Nat.le_trans (minimalLabel q d disagreesOther hlabel) (hq.2 c walk)

theorem no_distinguishing_word_of_unreachable_mismatches (left : L → S → L) (right : R → S → R)
    (fee : (L × R) → S → Nat) (start : L × R) (acceptL : L → Bool) (acceptR : R → Bool)
    (label : (L × R) → Option Nat) (rank : (L × R) → Nat)
    (sourceZero : label start = some 0) (edgeBound : EdgeBound (edge left right fee) label)
    (predecessor : ∀ q n, label q = some n → q = start ∨
      ∃ p, TightPredecessor (edge left right fee) label p q n ∧ rank p < rank q)
    (unreachable : ∀ q, disagrees acceptL acceptR q → label q = none) :
    ∀ word, ¬ disagrees acceptL acceptR (ends left right start word) := by
  intro word h
  let q := ends left right start word
  let c := cost left right fee start word
  have walk := (word_walk_cost_iff left right fee start q c).mpr ⟨word, rfl, rfl⟩
  have sound := weighted_path_certificate_sound (edge left right fee) start label rank
    sourceZero edgeBound predecessor q
  rw [unreachable q h] at sound
  exact sound c walk
