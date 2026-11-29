namespace TruthHarness.Sorting.Ranked

open TruthHarness.Sorting.Compact

structure Entry where
  state : State
  bound : Nat

inductive Index where
  | empty
  | branch : Nat → Entry → Index → Index → Index

def key (n : Nat) (s : State) : Nat := s.foldl (fun result code => result * (2 ^ n) + code) 0

def Index.find (target : State) (code : Nat) : Index → Option Nat
  | .empty => none
  | .branch position row lower higher =>
    if code < position then lower.find target code
    else if position < code then higher.find target code
    else if row.state = target then some row.bound else none

def Index.entries : Index → List Entry
  | .empty => []
  | .branch _ row lower higher => row :: lower.entries ++ higher.entries

theorem find_sound {target : State} {code rank : Nat} {index : Index}
    (h : index.find target code = some rank) : ⟨target, rank⟩ ∈ index.entries := by
  induction index with
  | empty => simp [Index.find] at h
  | branch position row lower higher hl hh =>
    simp only [Index.find] at h
    unfold Index.entries
    split at h
    · exact List.mem_cons_of_mem _ (List.mem_append_left _ (hl h))
    · split at h
      · exact List.mem_cons_of_mem _ (List.mem_append_right _ (hh h))
      · split at h
        · rename_i hs
          have hr : row.bound = rank := Option.some.inj h
          have he : row = ⟨target, rank⟩ := by cases row; simp_all
          subst row
          exact List.mem_cons_self ..
        · contradiction

def checkMove {n : Nat} (all : Index) (row : Entry) : Option (Comparator n) → Bool
  | none => true
  | some cmp =>
    if row.state.any (inverted cmp) then
      let next := applyOption (some cmp) row.state
      match all.find next (key n next) with
      | none => false
      | some bound => decide (row.bound ≤ bound + 1)
    else true

def checkEntry (n : Nat) (all : Index) (row : Entry) : Bool :=
  if row.bound = 0 then true
  else !(passingState n row.state) &&
    (if row.bound = 1 then true else (actions n).all (checkMove all row))

def checkNodes (n : Nat) (all : Index) : Index → Bool
  | .empty => true
  | .branch _ row lower higher => checkEntry n all row && checkNodes n all lower && checkNodes n all higher

theorem checkNodes_member {n : Nat} {all tree : Index} {row : Entry}
    (h : checkNodes n all tree = true) (member : row ∈ tree.entries) : checkEntry n all row = true := by
  induction tree with
  | empty => exact (List.not_mem_nil member).elim
  | branch _ here lower higher hl hh =>
    simp only [checkNodes, Bool.and_eq_true] at h
    rcases List.mem_cons.mp member with rfl | other
    · exact h.1.1
    · rcases List.mem_append.mp other with inLower | inHigher
      · exact hl h.1.2 inLower
      · exact hh h.2 inHigher

theorem bounded_state {n : Nat} (index : Index) (checked : checkNodes n index index = true)
    (tail : Network n) {s : State} {rank : Nat} (member : ⟨s, rank⟩ ∈ index.entries)
    (small : tail.length < rank) : passingState n (s.map (runWords tail)) = false := by
  induction tail generalizing s rank with
  | nil =>
    have root := checkNodes_member checked member
    have positive : rank ≠ 0 := by simp at small; omega
    simp only [checkEntry, positive, ite_false, Bool.and_eq_true] at root
    simpa [runWords, Bool.not_eq_true'] using root.1
  | cons cmp rest ih =>
    have root := checkNodes_member checked member
    have positive : rank ≠ 0 := by simp only [List.length_cons] at small; omega
    have atLeastTwo : rank ≠ 1 := by simp only [List.length_cons] at small; omega
    simp only [checkEntry, positive, atLeastTwo, ite_false, Bool.and_eq_true] at root
    let after := s.map (applyWord cmp)
    have result : (s.map (runWords (cmp :: rest))) = after.map (runWords rest) := by
      simp only [after, List.map_map, Function.comp_def, runWords]
    rw [result]
    cases hc : s.any (inverted cmp) with
    | false =>
      dsimp [after]
      rw [unchanged cmp s hc]
      exact ih member (by simp only [List.length_cons] at small; omega)
    | true =>
      have hm := List.all_eq_true.mp root.2 (some cmp) (action_mem (some cmp))
      change (if s.any (inverted cmp) then
        (match index.find after (key n after) with | none => false | some bound => decide (rank ≤ bound + 1))
        else true) = true at hm
      cases hf : index.find after (key n after) with
      | none => simp [hc, hf] at hm
      | some bound =>
        have step : rank ≤ bound + 1 := by simpa [hc, hf] using hm
        apply ih (find_sound hf)
        simp only [List.length_cons] at small
        omega

theorem suffix_bound {n : Nat} (pre : Network n) (tests : List Nat) (index : Index) (rank : Nat)
    (checked : checkNodes n index index = true)
    (start : index.find (tests.map (runWords pre)) (key n (tests.map (runWords pre))) = some rank) :
    ∀ tail : Network n, tail.length < rank → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail budget attempted
  have bits := sorts_nat_sorts_bits attempted
  have bound := bounded_state index checked tail (find_sound start) budget
  have contradiction : passingState n ((tests.map (runWords pre)).map (runWords tail)) = true := by
    unfold passingState
    rw [List.all_eq_true, List.map_map]
    intro result hm
    obtain ⟨code, _, rfl⟩ := List.mem_map.mp hm
    apply passingWord_of_sorted
    change Sorted bitLE (word (runWords tail (runWords pre code)))
    rw [← runWords_append, runWords_correct]
    exact bits (word code)
  exact Bool.noConfusion (bound.symm.trans contradiction)

end TruthHarness.Sorting.Ranked
