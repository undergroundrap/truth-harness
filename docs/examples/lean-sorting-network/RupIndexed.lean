namespace TruthHarness.Rup

inductive ClauseTable where
  | empty
  | entry : Nat → Clause → ClauseTable
  | fork : ClauseTable → ClauseTable → ClauseTable

def ClauseTable.holds (a : Nat → Bool) : ClauseTable → Prop
  | .empty => True
  | .entry _ clause => Clause.Holds a clause
  | .fork left right => left.holds a ∧ right.holds a

def ClauseTable.put (id : Nat) (clause : Clause) : Nat → ClauseTable → ClauseTable
  | 0, _ => .entry id clause
  | bit + 1, .fork left right =>
    if id.testBit bit then .fork left (put id clause bit right)
    else .fork (put id clause bit left) right
  | bit + 1, _ =>
    if id.testBit bit then .fork .empty (put id clause bit .empty)
    else .fork (put id clause bit .empty) .empty

def ClauseTable.get (id : Nat) : Nat → ClauseTable → Option Clause
  | 0, .entry index clause => if index = id then some clause else none
  | bit + 1, .fork left right => get id bit (if id.testBit bit then right else left)
  | _, _ => none

theorem ClauseTable.put_holds {a id clause bits table}
    (ht : holds a table) (hc : Clause.Holds a clause) :
    holds a (put id clause bits table) := by
  induction bits generalizing table with
  | zero => exact hc
  | succ bit ih =>
    cases table <;> cases hb : id.testBit bit <;> simp only [put, hb, ↓reduceIte, holds] at ht ⊢
    · exact ⟨ih trivial, trivial⟩
    · exact ⟨trivial, ih trivial⟩
    · exact ⟨ih trivial, trivial⟩
    · exact ⟨trivial, ih trivial⟩
    · exact ⟨ih ht.1, ht.2⟩
    · exact ⟨ht.1, ih ht.2⟩

theorem ClauseTable.get_holds {a id bits table clause}
    (ht : holds a table) (hg : get id bits table = some clause) : Clause.Holds a clause := by
  induction bits generalizing table with
  | zero =>
    cases table <;> simp [get] at hg
    rename_i index stored
    exact hg.2 ▸ ht
  | succ bit ih =>
    cases table <;> simp only [get] at hg
    · contradiction
    · contradiction
    · cases hb : id.testBit bit <;> simp only [hb, ↓reduceIte] at hg
      · exact ih ht.1 hg
      · exact ih ht.2 hg

def ClauseTable.seed (bits : Nat) (id : Nat) (table : ClauseTable) : Formula → ClauseTable
  | [] => table
  | c :: rest => seed bits (id + 1) (table.put id c bits) rest

theorem ClauseTable.seed_holds {a db bits id table}
    (ht : holds a table) (hd : Formula.Holds a db) : holds a (seed bits id table db) := by
  induction db generalizing table id with
  | nil => exact ht
  | cons c rest ih =>
    refine ih (put_holds ht (hd c (List.mem_cons_self ..))) ?_
    exact fun other hm => hd other (List.mem_cons_of_mem _ hm)

def ClauseTable.select (table : ClauseTable) (bits : Nat) : List Nat → Option (List Clause)
  | [] => some []
  | id :: ids => do
    let clause ← table.get id bits
    let rest ← table.select bits ids
    pure (clause :: rest)

theorem ClauseTable.select_holds {a table bits ids hints} (ht : holds a table)
    (hs : table.select bits ids = some hints) : Formula.Holds a hints := by
  induction ids generalizing hints with
  | nil =>
    simp [select] at hs
    subst hints
    intro c hm
    exact (List.not_mem_nil hm).elim
  | cons id ids ih =>
    simp only [select] at hs
    cases hg : table.get id bits with
    | none => simp [hg] at hs
    | some clause =>
      cases hr : table.select bits ids with
      | none => simp [hg, hr] at hs
      | some rest =>
        simp [hg, hr] at hs
        subst hints
        intro c hm
        rcases List.mem_cons.mp hm with rfl | hm
        · exact get_holds ht hg
        · exact ih hr _ hm

def checkTable (bits : Nat) (nextId : Nat) (table : ClauseTable) : List Step → Bool
  | [] => false
  | step :: rest =>
    match table.select bits step.hints with
    | none => false
    | some hints =>
      if checkRup step.clause hints then
        if step.clause.isEmpty then rest.isEmpty
        else checkTable bits (nextId + 1) (table.put nextId step.clause bits) rest
      else false

theorem checkTable_sound {a bits nextId table proof}
    (ht : ClauseTable.holds a table) (h : checkTable bits nextId table proof = true) : False := by
  induction proof generalizing nextId table with
  | nil => simp [checkTable] at h
  | cons step rest ih =>
    simp only [checkTable] at h
    cases hs : table.select bits step.hints with
    | none => simp [hs] at h
    | some hints =>
      simp only [hs] at h
      by_cases hr : checkRup step.clause hints = true
      · have hc := rup_sound (ClauseTable.select_holds ht hs) hr
        rw [ite_eq_left hr] at h
        by_cases he : step.clause.isEmpty = true
        · rw [List.isEmpty_iff.mp he] at hc
          obtain ⟨l, hm, _⟩ := hc
          exact List.not_mem_nil hm
        · rw [ite_eq_right he] at h
          exact ih (ClauseTable.put_holds ht hc) h
      · simp [hr] at h

def checkIndexed (db : Formula) (proof : List Step) (bits : Nat) : Bool :=
  checkTable bits db.length (ClauseTable.seed bits 0 .empty db) proof

theorem indexed_sound {db : Formula} {proof : List Step} {bits : Nat}
    (h : checkIndexed db proof bits = true) : Formula.Unsat db := by
  intro a hd
  exact checkTable_sound (ClauseTable.seed_holds (table := .empty) trivial hd) h

end TruthHarness.Rup