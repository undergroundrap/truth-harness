namespace TruthHarness.Sorting.SubsetReachability

open TruthHarness.Sorting.Compact

def Subset (a b : State) : Prop := ∀ code ∈ a, code ∈ b

theorem trans {a b c : State} (ab : Subset a b) (bc : Subset b c) : Subset a c :=
  fun word seen => bc word (ab word seen)

theorem moves_subset {n : Nat} (move : Option (Comparator n)) {a b : State}
    (small : Subset a b) : Subset (applyOption move a) (applyOption move b) := by
  cases move with
  | none => exact small
  | some cmp =>
    intro code found
    obtain ⟨input, member, result⟩ := List.mem_map.mp found
    exact List.mem_map.mpr ⟨input, small input member, result⟩

def contained (a b : State) : Bool := a.all (fun code => decide (code ∈ b))

theorem contained_sound {a b : State} (ok : contained a b = true) : Subset a b :=
  fun code hm => of_decide_eq_true (List.all_eq_true.mp ok code hm)

structure Row where
  state : State
  refs : List Nat

inductive Table where
  | empty
  | node : Nat → Row → Table → Table → Table

def Table.states : Table → Layer
  | .empty => []
  | .node _ row left right => row.state :: left.states ++ right.states

def Table.atKey (key : Nat) : Table → Option State
  | .empty => none
  | .node id row left right =>
    if key < id then left.atKey key
    else if id < key then right.atKey key
    else some row.state

theorem Table.lookup_mem {table : Table} {key : Nat} {state : State}
    (h : atKey key table = some state) : state ∈ table.states := by
  induction table with
  | empty => simp [atKey] at h
  | node keyHere row left right hl hr =>
    simp only [atKey] at h
    unfold states
    split at h
    · exact List.mem_cons_of_mem _ (List.mem_append_left _ (hl h))
    · split at h
      · exact List.mem_cons_of_mem _ (List.mem_append_right _ (hr h))
      · rw [← Option.some.inj h]
        exact List.mem_cons_self ..

def selectedMoves (n : Nat) (state : State) : List (Option (Comparator n)) :=
  (actions n).filter (fun move => match move with
    | none => true
    | some cmp => state.any (inverted cmp))

def checkRefs {n : Nat} (next : Table) (state : State) :
    List (Option (Comparator n)) → List Nat → Bool
  | [], [] => true
  | move :: moves, ref :: refs =>
    match next.atKey ref with
    | none => false
    | some witness => contained witness (applyOption move state) && checkRefs next state moves refs
  | _, _ => false

theorem checkRefs_sound {n : Nat} (next : Table) (state : State)
    {moves : List (Option (Comparator n))} {refs : List Nat}
    (ok : checkRefs next state moves refs = true) (move : Option (Comparator n)) (used : move ∈ moves) :
    ∃ after ∈ next.states, Subset after (applyOption move state) := by
  induction moves generalizing refs with
  | nil => exact (List.not_mem_nil used).elim
  | cons step rest ih =>
    cases refs with
    | nil => simp [checkRefs] at ok
    | cons id later =>
      simp only [checkRefs] at ok
      cases hit : next.atKey id with
      | none => simp [hit] at ok
      | some target =>
        simp only [hit, Bool.and_eq_true] at ok
        rcases List.mem_cons.mp used with rfl | small
        · exact ⟨target, Table.lookup_mem hit, contained_sound ok.1⟩
        · exact ih ok.2 small

def rowCheck (n : Nat) (next : Table) (row : Row) : Bool :=
  checkRefs next row.state (selectedMoves n row.state) row.refs

theorem rowCheck_sound {n : Nat} {next : Table} {row : Row} (check : rowCheck n next row = true)
    (move : Option (Comparator n)) :
    ∃ witness ∈ next.states, Subset witness (applyOption move row.state) := by
  have identity : (none : Option (Comparator n)) ∈ selectedMoves n row.state := by
    exact List.mem_filter.mpr ⟨action_mem none, rfl⟩
  cases move with
  | none => exact checkRefs_sound next row.state check none identity
  | some cmp =>
    cases moves : row.state.any (inverted cmp) with
    | true =>
      have use : some cmp ∈ selectedMoves n row.state := List.mem_filter.mpr ⟨action_mem (some cmp), moves⟩
      exact checkRefs_sound next row.state check (some cmp) use
    | false =>
      have h := checkRefs_sound next row.state check none identity
      simpa [applyOption, unchanged cmp row.state moves] using h

def tabCheck (n : Nat) (next : Table) : Table → Bool
  | .empty => true
  | .node _ row left right => rowCheck n next row && tabCheck n next left && tabCheck n next right

theorem tabCheck_sound {n : Nat} {now next : Table} {state : State}
    (ok : tabCheck n next now = true) (member : state ∈ now.states)
    (move : Option (Comparator n)) :
    ∃ witness ∈ next.states, Subset witness (applyOption move state) := by
  induction now with
  | empty => exact (List.not_mem_nil member).elim
  | node id row left right ihl ihr =>
    simp only [tabCheck, Bool.and_eq_true] at ok
    rcases List.mem_cons.mp member with same | rest
    · subst state
      exact rowCheck_sound ok.1.1 move
    · rcases List.mem_append.mp rest with low | high
      · exact ihl ok.1.2 low
      · exact ihr ok.2 high

def chainCheck (n : Nat) (now : Table) : List Table → Bool
  | [] => true
  | next :: rest => tabCheck n next now && chainCheck n next rest

def endTable (now : Table) : List Table → Table
  | [] => now
  | next :: rest => endTable next rest

theorem covers_tail {n : Nat} (levels : List Table) {now : Table} {s real : State}
    (checked : chainCheck n now levels = true) (member : s ∈ now.states) (origin : Subset s real)
    (tail : Network n) (budget : tail.length ≤ levels.length) :
    ∃ target ∈ (endTable now levels).states, Subset target (real.map (runWords tail)) := by
  induction levels generalizing now s real tail with
  | nil =>
    have he : tail.length = 0 := Nat.eq_zero_of_le_zero budget
    have ht : tail = [] := List.length_eq_zero_iff.mp he
    subst tail
    exact ⟨s, member, fun w h => List.mem_map.mpr ⟨w, origin w h, rfl⟩⟩
  | cons next rest ih =>
    simp only [chainCheck, Bool.and_eq_true] at checked
    cases tail with
    | nil =>
      obtain ⟨rep, hr, small⟩ := tabCheck_sound checked.1 member none
      exact ih checked.2 hr (trans small origin) [] (by simp)
    | cons move tail =>
      obtain ⟨rep, hr, small⟩ := tabCheck_sound checked.1 member (some move)
      have nextSubset := trans small (moves_subset (some move) origin)
      have within : tail.length ≤ rest.length := Nat.le_of_succ_le_succ budget
      simpa only [endTable, applyOption, List.map_map, Function.comp_def, runWords] using
        ih checked.2 hr nextSubset tail within

theorem lower_bound {n : Nat} (pre : Network n) (tests : List Nat) (first : Table) (levels : List Table)
    (init : ∃ initial ∈ first.states, Subset initial (tests.map (runWords pre)))
    (covered : chainCheck n first levels = true)
    (fails : (endTable first levels).states.all (fun state => !passingState n state) = true) :
    ∀ tail : Network n, tail.length ≤ levels.length → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail budget sorter
  obtain ⟨s, hs, start⟩ := init
  obtain ⟨target, there, origin⟩ := covers_tail levels covered hs start tail budget
  have passed : passingState n target = true := by
    rw [passingState, List.all_eq_true]
    intro code observed
    obtain ⟨mid, hm, finalEq⟩ := List.mem_map.mp (origin code observed)
    obtain ⟨initial, _, prefixEq⟩ := List.mem_map.mp hm
    apply passingWord_of_sorted
    rw [← finalEq, ← prefixEq, ← runWords_append, runWords_correct]
    exact sorts_nat_sorts_bits sorter _
  have sought := List.all_eq_true.mp fails target there
  simp [passed] at sought

end TruthHarness.Sorting.SubsetReachability