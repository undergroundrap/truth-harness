namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup TruthHarness.Sorting.EndGame

def forbiddenLast {n slots : Nat} (stage : Fin slots) (act : Option (Comparator n)) : Bool :=
  match act with
  | none => false
  | some c => decide (stage.val + 1 = slots ∧ c.low.val + 1 < c.high.val)

def finalClauses (n slots : Nat) (tests : List Nat) : Formula :=
  (List.finRange slots).flatMap (fun stage =>
    ((List.finRange (actions n).length).filter (fun id => forbiddenLast stage (actions n)[id])).map
      (fun id => [(pickId (tests := tests) stage id, false)]))

def finalFormula {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : Formula :=
  sparseFormula pre slots tests width ++ finalClauses n slots tests

theorem final_satisfiable {n : Nat} (pre tail : Network n) (slots : Nat)
    (tests : List Nat) (width : Nat) (hlen : tail.length ≤ slots)
    (hsort : Sorts bitLE (pre ++ tail)) : ∃ a, Formula.Holds a (finalFormula pre slots tests width) := by
  obtain ⟨normal, size, sorts, final⟩ := normalizeFinalSlot pre tail slots hlen hsort
  obtain ⟨choice, a, action, pick, base⟩ := sparse_satisfiable_with_choices pre normal slots tests width size sorts
  refine ⟨a, holds_append.mpr ⟨base, ?_⟩⟩
  apply holds_flatMap
  intro stage _
  apply holds_map
  intro id mem
  have forbidden := (List.mem_filter.mp mem).2
  have different : id ≠ choice stage := by
    intro same
    rw [same, action stage] at forbidden
    cases happened : normal[stage.val]? with
    | none => simp [happened, forbiddenLast] at forbidden
    | some c =>
      simp only [happened, forbiddenLast, decide_eq_true_eq] at forbidden
      have adjacent := final stage forbidden.1 c happened
      omega
  refine ⟨(pickId (tests := tests) stage id, false), by simp, ?_⟩
  change a (pickId (tests := tests) stage id) = false
  simp [pick, different]

theorem final_bound {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat)
    (unsat : Formula.Unsat (finalFormula pre slots tests width)) :
    ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail hlen hsort
  obtain ⟨a, ha⟩ := final_satisfiable pre tail slots tests width hlen (sorts_nat_sorts_bits hsort)
  exact unsat a ha

end TruthHarness.Sorting.Trace