namespace TruthHarness.Rank

structure Entry (State : Type) where
  state : State
  bound : Nat

inductive Index (State : Type) where
  | empty
  | branch : Nat → Entry State → Index State → Index State → Index State

def Index.find {State : Type} [DecidableEq State] (target : State) (code : Nat) : Index State → Option Nat
  | .empty => none
  | .branch position row lower higher =>
    if code < position then lower.find target code
    else if position < code then higher.find target code
    else if row.state = target then some row.bound else none

def Index.entries {State : Type} : Index State → List (Entry State)
  | .empty => []
  | .branch _ row lower higher => row :: lower.entries ++ higher.entries

theorem find_sound {State : Type} [DecidableEq State] {target : State} {code rank : Nat} {index : Index State}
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
        · have hr : row.bound = rank := Option.some.inj h
          have he : row = ⟨target, rank⟩ := by cases row; simp_all
          subst row
          exact List.mem_cons_self ..
        · contradiction

structure Model (State Move : Type) where
  moves : List Move
  step : Move → State → State
  fixed : Move → State → Bool
  key : State → Nat
  passes : State → Bool

def checkMove {State Move : Type} [DecidableEq State]
    (system : Model State Move) (all : Index State) (row : Entry State) (move : Move) : Bool :=
  if system.fixed move row.state then true
  else let next := system.step move row.state
       match all.find next (system.key next) with
       | none => false
       | some bound => decide (row.bound ≤ bound + 1)

def checkEntry {State Move : Type} [DecidableEq State]
    (system : Model State Move) (all : Index State) (row : Entry State) : Bool :=
  if row.bound = 0 then true
  else !(system.passes row.state) &&
    (if row.bound = 1 then true else system.moves.all (checkMove system all row))

def checkNodes {State Move : Type} [DecidableEq State]
    (system : Model State Move) (all : Index State) : Index State → Bool
  | .empty => true
  | .branch _ row lower higher =>
    checkEntry system all row && checkNodes system all lower && checkNodes system all higher

theorem checkNodes_member {State Move : Type} [DecidableEq State] {system : Model State Move}
    {all tree : Index State} {row : Entry State}
    (h : checkNodes system all tree = true) (member : row ∈ tree.entries) : checkEntry system all row = true := by
  induction tree with
  | empty => exact (List.not_mem_nil member).elim
  | branch _ here lower higher hl hh =>
    simp only [checkNodes, Bool.and_eq_true] at h
    rcases List.mem_cons.mp member with rfl | other
    · exact h.1.1
    · rcases List.mem_append.mp other with inLower | inHigher
      · exact hl h.1.2 inLower
      · exact hh h.2 inHigher

def run {State Move : Type} (system : Model State Move) : List Move → State → State
  | [], state => state
  | move :: rest, state => run system rest (system.step move state)

theorem shorter_path_fails {State Move : Type} [DecidableEq State]
    (system : Model State Move) (index : Index State) (checked : checkNodes system index index = true)
    (identities : ∀ m s, system.fixed m s = true → system.step m s = s)
    (path : List Move) (legal : ∀ m ∈ path, m ∈ system.moves) {s : State} {rank : Nat}
    (member : ⟨s, rank⟩ ∈ index.entries) (small : path.length < rank) :
    system.passes (run system path s) = false := by
  induction path generalizing s rank with
  | nil =>
    have root := checkNodes_member checked member
    have positive : rank ≠ 0 := by simp at small; omega
    simp only [checkEntry, positive, ite_false, Bool.and_eq_true] at root
    simpa [run, Bool.not_eq_true'] using root.1
  | cons move rest ih =>
    have root := checkNodes_member checked member
    have positive : rank ≠ 0 := by simp only [List.length_cons] at small; omega
    have atLeastTwo : rank ≠ 1 := by simp only [List.length_cons] at small; omega
    have legalTail : ∀ m ∈ rest, m ∈ system.moves := fun m hm => legal m (List.mem_cons_of_mem _ hm)
    simp only [checkEntry, positive, atLeastTwo, ite_false, Bool.and_eq_true] at root
    simp only [run]
    cases fixed : system.fixed move s with
    | true =>
      rw [identities move s fixed]
      exact ih legalTail member (by simp only [List.length_cons] at small; omega)
    | false =>
      have hm := List.all_eq_true.mp root.2 move (legal move (List.mem_cons_self ..))
      let after := system.step move s
      change (if system.fixed move s then true else
        (match index.find after (system.key after) with
          | none => false
          | some bound => decide (rank ≤ bound + 1))) = true at hm
      cases hf : index.find after (system.key after) with
      | none => simp [fixed, hf] at hm
      | some bound =>
        have step : rank ≤ bound + 1 := by simpa [fixed, hf] using hm
        apply ih legalTail (find_sound hf)
        simp only [List.length_cons] at small
        omega

end TruthHarness.Rank
