namespace TruthHarness.Sorting.OutputSet

open TruthHarness.Sorting.Compact

def insert (word : Nat) : State → State
  | [] => [word]
  | x :: rest =>
    if word < x then word :: x :: rest
    else if word = x then x :: rest
    else x :: insert word rest

theorem mem_insert (state : State) (word code : Nat) :
    code ∈ insert word state ↔ code = word ∨ code ∈ state := by
  induction state with
  | nil => simp [insert]
  | cons x rest ih =>
    by_cases order : word < x
    · simp [insert, order]
    · by_cases equal : word = x
      · subst word; simp [insert]
      · simp only [insert, order, equal, ↓reduceIte, List.mem_cons, ih]
        exact ⟨fun h => h.elim (fun q => Or.inr (Or.inl q))
          (fun q => q.elim Or.inl (fun r => Or.inr (Or.inr r))),
          fun h => h.elim (fun q => Or.inr (Or.inl q))
          (fun q => q.elim Or.inl (fun r => Or.inr (Or.inr r)))⟩

def canonical : State → State
  | [] => []
  | word :: rest => insert word (canonical rest)

theorem mem_canonical (state : State) (code : Nat) : code ∈ canonical state ↔ code ∈ state := by
  induction state with
  | nil => rfl
  | cons w rest ih => simp [canonical, mem_insert, ih]

def step {n : Nat} (cmp : Comparator n) (state : State) : State :=
  if state.any (inverted cmp) then canonical (state.map (applyWord cmp))
  else state

theorem step_image {n : Nat} (cmp : Comparator n) (state : State) {code : Nat}
    (h : code ∈ step cmp state) : ∃ before ∈ state, applyWord cmp before = code := by
  cases move : state.any (inverted cmp) with
  | false =>
    rw [step, move] at h
    change code ∈ state at h
    have present : code ∈ state.map (applyWord cmp) := by
      rwa [unchanged cmp state move]
    exact List.mem_map.mp present
  | true =>
    rw [step, move] at h
    change code ∈ canonical (state.map (applyWord cmp)) at h
    exact List.mem_map.mp ((mem_canonical _ _).mp h)

def model (n : Nat) : Rank.Model State (Option (Comparator n)) where
  moves := actions n
  step := fun cmp state => match cmp with | none => state | some c => step c state
  fixed := fun cmp state => match cmp with | none => true | some c => !state.any (inverted c)
  key := fun state => state.foldl (fun acc word => acc * (2 ^ n) + word) 1
  passes := passingState n

theorem fixed_step {n : Nat} (cmp : Option (Comparator n)) (state : State)
    (fixed : (model n).fixed cmp state = true) : (model n).step cmp state = state := by
  cases cmp with
  | none => rfl
  | some c =>
    change !(state.any (inverted c)) = true at fixed
    have noneMoves : state.any (inverted c) = false := by
      cases check : state.any (inverted c) with
      | false => rfl
      | true => simp [check] at fixed
    change step c state = state
    simp [step, noneMoves]

theorem run_image {n : Nat} (net : Network n) (state : State) {code : Nat}
    (h : code ∈ Rank.run (model n) (net.map some) state) :
    ∃ input ∈ state, runWords net input = code := by
  induction net generalizing state with
  | nil => exact ⟨code, h, rfl⟩
  | cons cmp rest ih =>
    change code ∈ Rank.run (model n) (rest.map some) (step cmp state) at h
    obtain ⟨after, found, result⟩ := ih (step cmp state) h
    obtain ⟨input, start, motion⟩ := step_image cmp state found
    exact ⟨input, start, by simpa [runWords, motion] using result⟩

theorem certified_bound {n : Nat} (pre : Network n) (tests : List Nat)
    (index : Rank.Index State) (rank : Nat) (checked : Rank.checkNodes (model n) index index = true)
    (start : let state := canonical (tests.map (runWords pre))
      index.find state ((model n).key state) = some rank) :
    ∀ tail : Network n, tail.length < rank → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail budget sorts
  let initial := canonical (tests.map (runWords pre))
  have legal : ∀ m ∈ tail.map some, m ∈ (model n).moves := fun m _ => action_mem m
  have small : (tail.map some).length < rank := by simpa using budget
  have fails := Rank.shorter_path_fails (model n) index checked fixed_step
    (tail.map some) legal (Rank.find_sound start) small
  have bits := sorts_nat_sorts_bits sorts
  have passes : (model n).passes (Rank.run (model n) (tail.map some) initial) = true := by
    change passingState n _ = true
    rw [passingState, List.all_eq_true]
    intro word member
    obtain ⟨intermediate, hm, he⟩ := run_image tail initial member
    obtain ⟨input, _, prefixWord⟩ := List.mem_map.mp ((mem_canonical _ _).mp hm)
    apply passingWord_of_sorted
    rw [← he, ← prefixWord, ← runWords_append, runWords_correct]
    exact bits _
  exact Bool.noConfusion (fails.symm.trans passes)

end TruthHarness.Sorting.OutputSet