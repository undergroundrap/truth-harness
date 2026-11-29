namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup

abbrev Atom (n slots : Nat) (tests : List Nat) :=
  Var slots (actions n).length tests.length n

def pickId {n slots : Nat} {tests : List Nat} (t : Fin slots) (a : Fin (actions n).length) : Nat :=
  (Var.pick t a : Atom n slots tests).code

def bitId {n slots : Nat} {tests : List Nat} (sample : Fin tests.length)
    (stage : Fin (slots + 1)) (wire : Fin n) : Nat :=
  (Var.value sample stage wire : Atom n slots tests).code

def initial {n : Nat} (pre : Network n) (tests : List Nat) (sample : Fin tests.length) : Wires n Bool :=
  run bitLE pre (word tests[sample])

def chooseAt (n slots : Nat) (tests : List Nat) (stage : Fin slots) : Clause :=
  (List.finRange (actions n).length).map (fun action => (pickId (tests := tests) stage action, true))

def startAt {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (sample : Fin tests.length) : Formula :=
  (List.finRange n).map (fun wire =>
    [(bitId (slots := slots) (tests := tests) sample 0 wire, initial pre tests sample wire)])

def finishAt (n slots : Nat) (tests : List Nat) (sample : Fin tests.length) : Formula :=
  (List.finRange n).filterMap (fun i => if h : i.val + 1 < n then some
    [(bitId (tests := tests) sample (Fin.last slots) i, false),
     (bitId (tests := tests) sample (Fin.last slots) ⟨i.val + 1, h⟩, true)] else none)

def transitionAt (n slots : Nat) (tests : List Nat) (sample : Fin tests.length)
    (stage : Fin slots) (choice : Fin (actions n).length) (wire : Fin n) : Formula :=
  let gate := outputGate (bitId (tests := tests) sample stage.castSucc) (actions n)[choice] wire
  guarded (pickId (tests := tests) stage choice)
    (gate.eqClauses (bitId (tests := tests) sample stage.succ wire))

def traceFormula {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) : Formula :=
  (List.finRange slots).map (chooseAt n slots tests) ++
  (List.finRange tests.length).flatMap (fun sample =>
    startAt pre slots tests sample ++ finishAt n slots tests sample ++
    (List.finRange slots).flatMap (fun stage =>
      (List.finRange (actions n).length).flatMap (fun choice =>
        (List.finRange n).flatMap (transitionAt n slots tests sample stage choice))))

theorem holds_append {a : Nat → Bool} {left right : Formula} :
    Formula.Holds a (left ++ right) ↔ Formula.Holds a left ∧ Formula.Holds a right := by
  constructor
  · intro h
    exact ⟨fun c hc => h c (List.mem_append_left _ hc), fun c hc => h c (List.mem_append_right _ hc)⟩
  · intro ⟨hl, hr⟩ c hc
    exact (List.mem_append.mp hc).elim (hl c) (hr c)

theorem holds_map {α : Type} {a : Nat → Bool} {xs : List α} {f : α → Clause}
    (h : ∀ x ∈ xs, Clause.Holds a (f x)) : Formula.Holds a (xs.map f) := by
  intro c hc
  obtain ⟨x, hx, rfl⟩ := List.mem_map.mp hc
  exact h x hx

theorem holds_flatMap {α : Type} {a : Nat → Bool} {xs : List α} {f : α → Formula}
    (h : ∀ x ∈ xs, Formula.Holds a (f x)) : Formula.Holds a (xs.flatMap f) := by
  intro c hc
  obtain ⟨x, hx, hc⟩ := List.mem_flatMap.mp hc
  exact h x hx c hc

theorem action_has_index {n : Nat} (c : Option (Comparator n)) :
    ∃ i : Fin (actions n).length, (actions n)[i] = c := by
  obtain ⟨i, hi, hc⟩ := List.getElem_of_mem (action_mem c)
  exact ⟨⟨i, hi⟩, hc⟩

theorem trace_satisfiable {n : Nat} (pre tail : Network n) (slots : Nat) (tests : List Nat)
    (lengthBound : tail.length ≤ slots) (sorts : Sorts bitLE (pre ++ tail)) :
    ∃ a, Formula.Holds a (traceFormula pre slots tests) := by
  let acts : Nat → Option (Comparator n) := fun k => tail[k]?
  let choice (stage : Fin slots) := Classical.choose (action_has_index (acts stage.val))
  have choice_spec (stage : Fin slots) : (actions n)[choice stage] = acts stage.val :=
    Classical.choose_spec (action_has_index (acts stage.val))
  let history (sample : Fin tests.length) := trace acts (initial pre tests sample)
  let value : Atom n slots tests → Bool := fun v =>
    match v with
    | .pick stage id => decide (id = choice stage)
    | .value sample stage wire => history sample stage.val wire
  have value_pick (stage : Fin slots) (id : Fin (actions n).length) :
      assignment value (pickId (tests := tests) stage id) = decide (id = choice stage) :=
    assignment_code value (.pick stage id)
  have value_bit (sample : Fin tests.length) (stage : Fin (slots + 1)) (wire : Fin n) :
      assignment value (bitId (tests := tests) sample stage wire) = history sample stage.val wire :=
    assignment_code value (.value sample stage wire)
  refine ⟨assignment value, holds_append.mpr ⟨?_, ?_⟩⟩
  · apply holds_map
    intro stage _
    refine ⟨(pickId (tests := tests) stage (choice stage), true), ?_, ?_⟩
    · exact List.mem_map.mpr ⟨choice stage, by simp, rfl⟩
    · change assignment value (pickId (tests := tests) stage (choice stage)) = true
      rw [value_pick, decide_eq_true_eq]
  · apply holds_flatMap
    intro sample _
    refine holds_append.mpr ⟨holds_append.mpr ⟨?_, ?_⟩, ?_⟩
    · apply holds_map
      intro wire _
      refine ⟨(bitId (slots := slots) (tests := tests) sample 0 wire, initial pre tests sample wire), by simp, ?_⟩
      exact value_bit sample 0 wire
    · intro clause hc
      obtain ⟨i, _, hclause⟩ := List.mem_filterMap.mp hc
      split at hclause
      next hi =>
        cases Option.some.inj hclause
        have hs : Sorted bitLE (history sample slots) := by
          change Sorted bitLE (trace acts (initial pre tests sample) slots)
          rw [padded_trace tail (initial pre tests sample) slots lengthBound]
          exact run_append pre tail (word tests[sample]) ▸ sorts (word tests[sample])
        let next : Fin n := ⟨i.val + 1, hi⟩
        rcases hs i next (Nat.le_succ i.val) with hl | hr
        · exact ⟨(bitId (tests := tests) sample (Fin.last slots) i, false), by simp,
            (value_bit sample (Fin.last slots) i).trans hl⟩
        · exact ⟨(bitId (tests := tests) sample (Fin.last slots) next, true), by simp [next],
            (value_bit sample (Fin.last slots) next).trans hr⟩
      next => contradiction
    · apply holds_flatMap
      intro stage _
      apply holds_flatMap
      intro id _
      apply holds_flatMap
      intro wire _
      apply guarded_holds
      intro selected
      apply Gate.eqClauses_hold
      have hid : id = choice stage := by
        change assignment value (pickId (tests := tests) stage id) = true at selected
        rw [value_pick, decide_eq_true_eq] at selected
        exact selected
      rw [value_bit]
      change history sample (stage.val + 1) wire =
        (outputGate (bitId (tests := tests) sample stage.castSucc) (actions n)[id] wire).eval (assignment value)
      have haction : (actions n)[id] = acts stage.val :=
        (congrArg (fun i : Fin (actions n).length => (actions n)[i]) hid).trans (choice_spec stage)
      have hstate : (fun j => assignment value (bitId (tests := tests) sample stage.castSucc j)) =
          history sample stage.val := by
        funext j
        exact value_bit sample stage.castSucc j
      rw [gate_eval, haction, hstate]
      rfl

theorem trace_bound {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat)
    (h : Formula.Unsat (traceFormula pre slots tests)) :
    ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail hlen hsort
  obtain ⟨a, ha⟩ := trace_satisfiable pre tail slots tests hlen (sorts_nat_sorts_bits hsort)
  exact h a ha

end TruthHarness.Sorting.Trace
