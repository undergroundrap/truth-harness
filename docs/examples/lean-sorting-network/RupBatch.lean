namespace TruthHarness.Rup

def Earlier (a : Nat → Bool) (table : ClauseTable) (bits cutoff : Nat) : Prop :=
  ∀ id, id < cutoff → ∀ clause, table.get id bits = some clause → Clause.Holds a clause

theorem Earlier.extend {a table bits cutoff next}
    (prior : Earlier a table bits cutoff) (value : table.get cutoff bits = some next)
    (truth : Clause.Holds a next) : Earlier a table bits (cutoff + 1) := by
  intro id before clause stored
  by_cases old : id < cutoff
  · exact prior id old clause stored
  · have same : id = cutoff := by omega
    subst id
    rw [value] at stored
    exact Option.some.inj stored ▸ truth

def ClauseTable.baseRange (t : ClauseTable) (bits : Nat) (start : Nat) : Formula → Bool
  | [] => true
  | c :: rest => decide (t.get start bits = some c) && baseRange t bits (start + 1) rest

theorem ClauseTable.baseRange_holds {a t bits start block}
    (check : baseRange t bits start block = true)
    (truth : Formula.Holds a block)
    (prior : Earlier a t bits start) : Earlier a t bits (start + block.length) := by
  induction block generalizing start with
  | nil => exact prior
  | cons c rest ih =>
    simp only [baseRange, Bool.and_eq_true, decide_eq_true_eq] at check
    have thisClause := truth c (List.mem_cons_self ..)
    have restClauses : Formula.Holds a rest := fun c hm => truth c (List.mem_cons_of_mem _ hm)
    have after := ih check.2 restClauses (prior.extend check.1 thisClause)
    have size : start + 1 + rest.length = start + (rest.length + 1) := by omega
    rw [size] at after
    exact after

def ClauseTable.hintsBefore (t : ClauseTable) (bits cutoff : Nat) : List Nat → Option (List Clause)
  | [] => some []
  | id :: rest =>
    if id < cutoff then do
      let c ← t.get id bits
      let cs ← hintsBefore t bits cutoff rest
      pure (c :: cs)
    else none

theorem ClauseTable.hintsBefore_holds {a t bits cutoff refs hints}
    (prior : Earlier a t bits cutoff) (found : hintsBefore t bits cutoff refs = some hints) :
    Formula.Holds a hints := by
  induction refs generalizing hints with
  | nil =>
    have eq : [] = hints := Option.some.inj found
    subst hints
    intro _ hm
    exact (List.not_mem_nil hm).elim
  | cons item rest ih =>
    by_cases early : item < cutoff
    · simp only [hintsBefore, early, ↓reduceIte] at found
      cases hg : t.get item bits with
      | none => simp [hg] at found
      | some head =>
        cases hr : hintsBefore t bits cutoff rest with
        | none => simp [hg, hr] at found
        | some tail =>
          simp [hg, hr] at found
          subst hints
          intro c hm
          rcases List.mem_cons.mp hm with rfl | hm
          · exact prior item early c hg
          · exact ih hr c hm
    · simp [hintsBefore, early] at found

def ClauseTable.stepAt (t : ClauseTable) (bits step : Nat) (refs : List Nat) : Bool :=
  match t.get step bits, t.hintsBefore bits step refs with
  | some clause, some hints => checkRup clause hints
  | _, _ => false

theorem ClauseTable.stepAt_holds {a t bits step refs}
    (checked : stepAt t bits step refs = true) (prior : Earlier a t bits step) :
    Earlier a t bits (step + 1) := by
  cases hc : t.get step bits with
  | none => simp [stepAt, hc] at checked
  | some clause =>
    cases hs : t.hintsBefore bits step refs with
    | none => simp [stepAt, hc, hs] at checked
    | some hints =>
      have hr : checkRup clause hints = true := by simpa [stepAt, hc, hs] using checked
      exact prior.extend hc (rup_sound (hintsBefore_holds prior hs) hr)

abbrev HintBlock := List (List Nat)

def ClauseTable.hintRange (t : ClauseTable) (bits start : Nat) : HintBlock → Bool
  | [] => true
  | refs :: rest => t.stepAt bits start refs && hintRange t bits (start + 1) rest

theorem ClauseTable.hintRange_holds {a t bits start block}
    (checked : hintRange t bits start block = true) (prior : Earlier a t bits start) :
    Earlier a t bits (start + block.length) := by
  induction block generalizing start with
  | nil => exact prior
  | cons refs rest ih =>
    simp only [hintRange, Bool.and_eq_true] at checked
    have after := ih checked.2 (stepAt_holds checked.1 prior)
    have size : start + 1 + rest.length = start + (rest.length + 1) := by omega
    rw [size] at after
    exact after

theorem holdsPart {a : Nat → Bool} {block : Formula} {blocks : List Formula}
    (truth : Formula.Holds a blocks.flatten) (part : block ∈ blocks) : Formula.Holds a block := by
  intro clause contains
  exact truth clause (List.mem_flatten.mpr ⟨block, part, contains⟩)

theorem emptyChecked {a t bits bound id}
    (truth : Earlier a t bits bound) (before : id < bound) (value : t.get id bits = some []) :
    False := by
  obtain ⟨l, hm, _⟩ := truth id before [] value
  exact List.not_mem_nil hm

end TruthHarness.Rup