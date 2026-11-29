namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup TruthHarness.Sorting.Normalization

def badNeighbors {n : Nat} : Option (Comparator n) → Option (Comparator n) → Bool
  | none, none => false
  | none, some _ => true
  | some a, none => decide (a.low.val + 1 < a.high.val)
  | some a, some b => decide (a.low = b.low ∧ a.high = b.high) ||
      decide ((a.low ≠ b.low ∧ a.low ≠ b.high ∧ a.high ≠ b.low ∧ a.high ≠ b.high) ∧
        priority b < priority a)

theorem noBadNeighbors {n : Nat} {fixed tail : Network n} {slots : Nat}
    (h : Canonical fixed tail slots) (i : Nat) : badNeighbors tail[i]? tail[i + 1]? = false := by
  cases prior : tail[i]? with
  | none =>
    cases after : tail[i + 1]? with
    | none => rfl
    | some b =>
      have outside : tail.length ≤ i := List.getElem?_eq_none_iff.mp prior
      have later : tail.length ≤ i + 1 := by omega
      rw [List.getElem?_eq_none later] at after
      contradiction
  | some a =>
    cases after : tail[i + 1]? with
    | none =>
      obtain ⟨before, eq⟩ := lastOfPadded tail i a prior after
      simp [badNeighbors, h.adjacentLast before a eq]
    | some b =>
      obtain ⟨before, finish, eq⟩ := nextPair tail i a b prior after
      have distinct : ¬(a.low = b.low ∧ a.high = b.high) := by
        intro same
        have e := equalOfWires same.1 same.2
        subst b
        exact h.duplicateFree before finish a eq
      have order : ¬((a.low ≠ b.low ∧ a.low ≠ b.high ∧ a.high ≠ b.low ∧ a.high ≠ b.high) ∧
          priority b < priority a) := by
        intro ⟨⟨ll, lh, hl, hh⟩, reversed⟩
        have sorted := h.orderedDisjoint before finish a b eq ⟨ll, lh, hl, hh⟩
        omega
      simp [badNeighbors, distinct, order]

def normalizedAt (n slots : Nat) (tests : List Nat) (stage : Fin slots) : Formula :=
  if next : stage.val + 1 < slots then
    (List.finRange (actions n).length).flatMap (fun a =>
      ((List.finRange (actions n).length).filter (fun b => badNeighbors (actions n)[a] (actions n)[b])).map (fun b =>
        [(pickId (tests := tests) stage a, false), (pickId (tests := tests) ⟨stage.val + 1, next⟩ b, false)]))
  else
    ((List.finRange (actions n).length).filter (fun a => badNeighbors (actions n)[a] none)).map (fun a =>
      [(pickId (tests := tests) stage a, false)])

def normalizedFormula {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : Formula :=
  sparseFormula pre slots tests width ++ (List.finRange slots).flatMap (normalizedAt n slots tests)

theorem normalized_satisfiable {n : Nat} (pre tail : Network n) (slots : Nat) (tests : List Nat) (width : Nat)
    (hlen : tail.length ≤ slots) (hsort : Sorts bitLE (pre ++ tail)) :
    ∃ a, Formula.Holds a (normalizedFormula pre slots tests width) := by
  obtain ⟨normal, good⟩ := normalize pre tail slots hlen hsort
  obtain ⟨choice, assignment, acts, picks, full⟩ :=
    sparse_satisfiable_with_choices pre normal slots tests width good.length good.sorts
  refine ⟨assignment, holds_append.mpr ⟨full, ?_⟩⟩
  apply holds_flatMap
  intro stage _
  unfold normalizedAt
  split
  · rename_i next
    let latter : Fin slots := ⟨stage.val + 1, next⟩
    apply holds_flatMap
    intro a _
    apply holds_map
    intro b hb
    by_cases e : a = choice stage
    · have wrong : b ≠ choice latter := by
        intro later
        have bad := (List.mem_filter.mp hb).2
        rw [e, later, acts stage, acts latter] at bad
        exact Bool.noConfusion ((noBadNeighbors good stage.val).symm.trans bad)
      refine ⟨(pickId (tests := tests) latter b, false), by simp [latter], ?_⟩
      change assignment (pickId (tests := tests) latter b) = false
      simp [picks, wrong]
    · refine ⟨(pickId (tests := tests) stage a, false), by simp, ?_⟩
      change assignment (pickId (tests := tests) stage a) = false
      simp [picks, e]
  · rename_i notNext
    apply holds_map
    intro a ha
    have wrong : a ≠ choice stage := by
      intro e
      have bad := (List.mem_filter.mp ha).2
      have noLater : normal[stage.val + 1]? = none :=
        List.getElem?_eq_none (Nat.le_trans good.length (Nat.le_of_not_gt notNext))
      rw [e, acts stage, ← noLater] at bad
      exact Bool.noConfusion ((noBadNeighbors good stage.val).symm.trans bad)
    refine ⟨(pickId (tests := tests) stage a, false), by simp, ?_⟩
    change assignment (pickId (tests := tests) stage a) = false
    simp [picks, wrong]

theorem normalized_bound {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat)
    (unsat : Formula.Unsat (normalizedFormula pre slots tests width)) :
    ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail hlen hsort
  obtain ⟨a, holds⟩ := normalized_satisfiable pre tail slots tests width hlen (sorts_nat_sorts_bits hsort)
  exact unsat a holds

end TruthHarness.Sorting.Trace