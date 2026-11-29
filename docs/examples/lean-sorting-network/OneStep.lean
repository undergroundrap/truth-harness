namespace TruthHarness.Sorting

open TruthHarness.Rup

def actions (n : Nat) : List (Option (Comparator n)) :=
  none :: (List.finRange n).flatMap (fun i => (List.finRange n).filterMap (fun j =>
    if h : i < j then some (some ⟨i, j, h⟩) else none))

theorem action_mem {n : Nat} (c : Option (Comparator n)) : c ∈ actions n := by
  cases c with
  | none => exact List.mem_cons_self ..
  | some c =>
    apply List.mem_cons_of_mem
    apply List.mem_flatMap.mpr
    refine ⟨c.low, by simp, List.mem_filterMap.mpr ?_⟩
    refine ⟨c.high, by simp, ?_⟩
    simp [c.ordered]

def optional : Option (Comparator n) → Network n
  | none => []
  | some c => [c]

def word {n : Nat} (code : Nat) : Wires n Bool := fun i => code.testBit i.val

def passes {n : Nat} (pre : Network n) (c : Option (Comparator n)) (code : Nat) : Bool :=
  let v := run bitLE (pre ++ optional c) (word code)
  (List.finRange n).all (fun i =>
    if h : i.val + 1 < n then decide (bitLE (v i) (v ⟨i.val + 1, h⟩)) else true)

def choiceClause (size : Nat) : Clause :=
  (List.finRange size).map (fun i => (i.val, true))

def forbidden {α : Type} (xs : List α) (ok : α → Bool) : Formula :=
  (List.finRange xs.length).filterMap (fun i =>
    if ok xs[i] then none else some [(i.val, false)])

def formula {n : Nat} (pre : Network n) (tests : List Nat) : Formula :=
  let opts := actions n
  choiceClause opts.length :: forbidden opts (fun c => tests.all (passes pre c))

theorem choice_holds {α : Type} (xs : List α) (ok : α → Bool)
    (i : Fin xs.length) (good : ok xs[i] = true) :
    Formula.Holds (fun v => decide (v = i.val))
      (choiceClause xs.length :: forbidden xs ok) := by
  intro clause h
  rcases List.mem_cons.mp h with rfl | h
  · refine ⟨(i.val, true), List.mem_map.mpr ⟨i, by simp, rfl⟩, ?_⟩
    simp [Lit.Holds]
  · obtain ⟨j, _, hfilter⟩ := List.mem_filterMap.mp h
    simp at hfilter
    by_cases he : j = i
    · subst j
      change ok xs[i.val] = true at good
      simp [good] at hfilter
    · have hid : j.val ≠ i.val := fun eq => he (Fin.ext eq)
      refine ⟨(j.val, false), by rw [← hfilter.2]; simp, ?_⟩
      simp [Lit.Holds, hid]

theorem oneStep_lower_bound {n : Nat} (pre : Network n) (tests : List Nat)
    (hu : Formula.Unsat (formula pre tests)) :
    ∀ tail : Network n, tail.length ≤ 1 → ¬Sorts bitLE (pre ++ tail) := by
  intro tail hlen hsort
  obtain ⟨c, rfl⟩ : ∃ c : Option (Comparator n), tail = optional c := by
    cases tail with
    | nil => exact ⟨none, rfl⟩
    | cons x xs =>
      cases xs with
      | nil => exact ⟨some x, rfl⟩
      | cons y ys => simp at hlen
  obtain ⟨i, hindex, hi⟩ := List.getElem_of_mem (action_mem c)
  let idx : Fin (actions n).length := ⟨i, hindex⟩
  apply hu _ (choice_holds (actions n) _ idx ?_)
  change tests.all (passes pre (actions n)[i]) = true
  rw [hi, List.all_eq_true]
  intro code _
  rw [passes, List.all_eq_true]
  intro j _
  split
  · rename_i h
    exact decide_eq_true (hsort (word code) j ⟨j.val + 1, h⟩ (Nat.le_succ j.val))
  · rfl

end TruthHarness.Sorting
