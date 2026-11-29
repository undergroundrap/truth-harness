namespace TruthHarness.Rup

abbrev Lit := Nat × Bool
abbrev Clause := List Lit
abbrev Formula := List Clause

def Lit.flip (l : Lit) : Lit := (l.1, !l.2)

def Lit.Holds (a : Nat → Bool) (l : Lit) : Prop := a l.1 = l.2

def Clause.Holds (a : Nat → Bool) (c : Clause) : Prop :=
  ∃ l ∈ c, Lit.Holds a l

def Formula.Holds (a : Nat → Bool) (f : Formula) : Prop :=
  ∀ c ∈ f, Clause.Holds a c

def Formula.Unsat (f : Formula) : Prop := ∀ a, ¬Formula.Holds a f

def TrailHolds (a : Nat → Bool) (trail : Clause) : Prop :=
  ∀ l ∈ trail, Lit.Holds a l

def remaining (trail clause : Clause) : Clause :=
  clause.filter (fun l => decide (Lit.flip l ∉ trail))

def propagate (trail : Clause) : List Clause → Bool
  | [] => false
  | clause :: rest =>
    match remaining trail clause with
    | [] => rest.isEmpty
    | [l] => propagate (l :: trail) rest
    | _ => false

theorem flip_holds_iff (a : Nat → Bool) (l : Lit) :
    Lit.Holds a (Lit.flip l) ↔ ¬ Lit.Holds a l := by
  obtain ⟨i, b⟩ := l
  cases b <;> cases h : a i <;> simp [Lit.flip, Lit.Holds, h]

theorem remaining_holds {a trail clause} (ht : TrailHolds a trail)
    (hc : Clause.Holds a clause) : Clause.Holds a (remaining trail clause) := by
  obtain ⟨l, hm, hl⟩ := hc
  refine ⟨l, List.mem_filter.mpr ⟨hm, ?_⟩, hl⟩
  simp only [decide_eq_true_eq]
  intro hflip
  exact (flip_holds_iff a l).mp (ht _ hflip) hl

theorem propagate_sound {a trail hints} (ht : TrailHolds a trail)
    (hh : Formula.Holds a hints) : propagate trail hints = false := by
  induction hints generalizing trail with
  | nil => rfl
  | cons clause rest ih =>
    have hc := remaining_holds ht (hh clause (List.mem_cons_self ..))
    have hr : Formula.Holds a rest := fun c h => hh c (List.mem_cons_of_mem _ h)
    simp only [propagate]
    split
    · rename_i h
      rw [h] at hc
      obtain ⟨l, hm, _⟩ := hc
      exact (List.not_mem_nil hm).elim
    · rename_i l h
      rw [h] at hc
      obtain ⟨m, hm, hp⟩ := hc
      have he : m = l := List.mem_singleton.mp hm
      apply ih _ hr
      intro x hx
      rcases List.mem_cons.mp hx with hxl | hx
      · subst x
        simpa [he] using hp
      · exact ht _ hx
    · rfl

def checkRup (clause : Clause) (hints : List Clause) : Bool :=
  propagate (clause.map Lit.flip) hints

theorem rup_sound {a clause hints} (hh : Formula.Holds a hints)
    (h : checkRup clause hints = true) : Clause.Holds a clause := by
  apply Classical.byContradiction
  intro hn
  have ht : TrailHolds a (clause.map Lit.flip) := by
    intro l hl
    obtain ⟨m, hm, rfl⟩ := List.mem_map.mp hl
    exact (flip_holds_iff a m).mpr (fun hp => hn ⟨m, hm, hp⟩)
  have hf := propagate_sound ht hh
  simp [checkRup, hf] at h

def select (db : Formula) : List Nat → Option (List Clause)
  | [] => some []
  | id :: ids => do
    let clause ← db[id]?
    let rest ← select db ids
    pure (clause :: rest)

theorem select_holds {a db ids hints} (hd : Formula.Holds a db)
    (hs : select db ids = some hints) : Formula.Holds a hints := by
  induction ids generalizing hints with
  | nil =>
    simp [select] at hs
    subst hints
    intro c hm
    exact (List.not_mem_nil hm).elim
  | cons id ids ih =>
    simp only [select] at hs
    cases hg : db[id]? with
    | none => simp [hg] at hs
    | some clause =>
      cases hr : select db ids with
      | none => simp [hg, hr] at hs
      | some rest =>
        simp [hg, hr] at hs
        subst hints
        intro c hm
        rcases List.mem_cons.mp hm with rfl | hm
        · exact hd _ (List.mem_of_getElem? hg)
        · exact ih hr _ hm

structure Step where
  clause : Clause
  hints : List Nat

def check (db : Formula) : List Step → Bool
  | [] => false
  | step :: steps =>
    match select db step.hints with
    | none => false
    | some hints =>
      if checkRup step.clause hints then
        if step.clause.isEmpty then steps.isEmpty
        else check (db ++ [step.clause]) steps
      else false

theorem check_sound {db : Formula} {proof : List Step} (h : check db proof = true) :
    Formula.Unsat db := by
  intro a hd
  induction proof generalizing db with
  | nil => simp [check] at h
  | cons step steps ih =>
    simp only [check] at h
    cases hs : select db step.hints with
    | none => simp [hs] at h
    | some hints =>
      simp only [hs] at h
      by_cases hr : checkRup step.clause hints = true
      · have hc := rup_sound (select_holds hd hs) hr
        rw [ite_eq_left hr] at h
        by_cases he : step.clause.isEmpty = true
        · have he' := List.isEmpty_iff.mp he
          rw [he'] at hc
          obtain ⟨l, hm, _⟩ := hc
          exact List.not_mem_nil hm
        · rw [ite_eq_right he] at h
          apply ih h
          intro c hm
          rcases List.mem_append.mp hm with hm | hm
          · exact hd c hm
          · rw [List.mem_singleton.mp hm]
            exact hc
      · simp [hr] at h

end TruthHarness.Rup
