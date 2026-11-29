namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup

def selectorId (n slots : Nat) (tests : List Nat) {width : Nat} (stage : Fin slots) (bit : Fin width) : Nat :=
  (SparseVar.selector stage bit : SparseVar slots (actions n).length tests.length n width).code

def selectorAt (n slots : Nat) (tests : List Nat) (width : Nat) (stage : Fin slots) : Formula :=
  (List.finRange (actions n).length).flatMap (fun id => (List.finRange width).map (fun b =>
    [(pickId (tests := tests) stage id, false), (selectorId n slots tests stage b, id.val.testBit b.val)]))

def touches {n : Nat} (c : Option (Comparator n)) (wire : Fin n) : Bool :=
  match c with
  | none => false
  | some cmp => decide (wire = cmp.low ∨ wire = cmp.high)

theorem not_touched {n : Nat} (c : Option (Comparator n)) (v : Wires n Bool) (wire : Fin n)
    (h : touches c wire ≠ true) : applyAction c v wire = v wire := by
  cases c with
  | none => rfl
  | some cmp =>
    have away : ¬(wire = cmp.low ∨ wire = cmp.high) := fun eq => h (decide_eq_true eq)
    have low : wire ≠ cmp.low := fun he => away (Or.inl he)
    have high : wire ≠ cmp.high := fun he => away (Or.inr he)
    simp [applyAction, Comparator.apply, low, high]

def frameChoices (n slots : Nat) (tests : List Nat) (stage : Fin slots) (wire : Fin n) : Clause :=
  ((List.finRange (actions n).length).filter (fun id => touches (actions n)[id] wire)).map
    (fun id => (pickId (tests := tests) stage id, true))

def frameAt (n slots : Nat) (tests : List Nat) (sample : Fin tests.length)
    (stage : Fin slots) (wire : Fin n) : Formula :=
  let old := bitId (tests := tests) sample stage.castSucc wire
  let out := bitId (tests := tests) sample stage.succ wire
  (Gate.eqClauses out (.copy old)).map (fun eq => frameChoices n slots tests stage wire ++ eq)

def pairAt (n slots : Nat) (tests : List Nat) (sample : Fin tests.length)
    (stage : Fin slots) (id : Fin (actions n).length) : Formula :=
  match (actions n)[id] with
  | none => []
  | some cmp =>
    let low := bitId (tests := tests) sample stage.castSucc cmp.low
    let high := bitId (tests := tests) sample stage.castSucc cmp.high
    let nextLow := bitId (tests := tests) sample stage.succ cmp.low
    let nextHigh := bitId (tests := tests) sample stage.succ cmp.high
    guarded (pickId (tests := tests) stage id)
      (Gate.eqClauses nextLow (.both low high) ++ Gate.eqClauses nextHigh (.either low high))

def sparseFormula {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : Formula :=
  (List.finRange slots).flatMap (fun stage => chooseAt n slots tests stage :: selectorAt n slots tests width stage) ++
  (List.finRange tests.length).flatMap (fun sample => startAt pre slots tests sample ++ finishAt n slots tests sample ++
    (List.finRange slots).flatMap (fun stage =>
      (List.finRange n).flatMap (frameAt n slots tests sample stage) ++
      (List.finRange (actions n).length).flatMap (pairAt n slots tests sample stage)))

theorem sparse_satisfiable_with_choices {n : Nat} (pre tail : Network n) (slots : Nat)
    (tests : List Nat) (width : Nat) (lengthBound : tail.length ≤ slots) (sorts : Sorts bitLE (pre ++ tail)) :
    ∃ (choice : Fin slots → Fin (actions n).length) (a : Nat → Bool),
      (∀ stage, (actions n)[choice stage] = tail[stage.val]?) ∧
      (∀ stage id, a (pickId (tests := tests) stage id) = decide (id = choice stage)) ∧
      Formula.Holds a (sparseFormula pre slots tests width) := by
  let acts : Nat → Option (Comparator n) := fun k => tail[k]?
  let choice (stage : Fin slots) := Classical.choose (action_has_index (acts stage.val))
  have choice_spec (stage : Fin slots) : (actions n)[choice stage] = acts stage.val :=
    Classical.choose_spec (action_has_index (acts stage.val))
  let history (sample : Fin tests.length) := trace acts (initial pre tests sample)
  let value : SparseVar slots (actions n).length tests.length n width → Bool := fun v =>
    match v with
    | .trace (.pick stage id) => decide (id = choice stage)
    | .trace (.value sample stage wire) => history sample stage.val wire
    | .selector stage bit => (choice stage).val.testBit bit.val
  let assignment := sparseAssignment value
  have value_pick (stage : Fin slots) (id : Fin (actions n).length) :
      assignment (pickId (tests := tests) stage id) = decide (id = choice stage) :=
    sparseAssignment_code value (.trace (.pick stage id))
  have value_bit (sample : Fin tests.length) (stage : Fin (slots + 1)) (wire : Fin n) :
      assignment (bitId (tests := tests) sample stage wire) = history sample stage.val wire :=
    sparseAssignment_code value (.trace (.value sample stage wire))
  have value_selector (stage : Fin slots) (bit : Fin width) :
      assignment (selectorId n slots tests stage bit) = (choice stage).val.testBit bit.val :=
    sparseAssignment_code value (.selector stage bit)
  refine ⟨choice, assignment, choice_spec, value_pick, holds_append.mpr ⟨?_, ?_⟩⟩
  · apply holds_flatMap
    intro stage _ c hc
    rcases List.mem_cons.mp hc with rfl | hc
    · refine ⟨(pickId (tests := tests) stage (choice stage), true), ?_, ?_⟩
      · exact List.mem_map.mpr ⟨choice stage, by simp, rfl⟩
      · change assignment (pickId (tests := tests) stage (choice stage)) = true
        rw [value_pick, decide_eq_true_eq]
    · obtain ⟨id, _, hclause⟩ := List.mem_flatMap.mp hc
      obtain ⟨b, _, rfl⟩ := List.mem_map.mp hclause
      by_cases hd : id = choice stage
      · refine ⟨(selectorId n slots tests stage b, id.val.testBit b.val), by simp, ?_⟩
        change assignment (selectorId n slots tests stage b) = _
        rw [value_selector, hd]
      · refine ⟨(pickId (tests := tests) stage id, false), by simp, ?_⟩
        change assignment (pickId (tests := tests) stage id) = false
        simp [value_pick, hd]
  · apply holds_flatMap
    intro sample _
    refine holds_append.mpr ⟨holds_append.mpr ⟨?_, ?_⟩, ?_⟩
    · apply holds_map
      intro wire _
      exact ⟨(bitId (slots := slots) (tests := tests) sample 0 wire, initial pre tests sample wire), by simp,
        value_bit sample 0 wire⟩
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
      apply holds_append.mpr
      constructor
      · apply holds_flatMap
        intro wire _ clause hclause
        obtain ⟨body, hm, rfl⟩ := List.mem_map.mp hclause
        by_cases htouch : touches (actions n)[choice stage] wire = true
        · refine ⟨(pickId (tests := tests) stage (choice stage), true), List.mem_append_left _ ?_, ?_⟩
          · apply List.mem_map.mpr
            exact ⟨choice stage, List.mem_filter.mpr ⟨by simp, htouch⟩, rfl⟩
          · change assignment (pickId (tests := tests) stage (choice stage)) = true
            rw [value_pick, decide_eq_true_eq]
        · have hkeep : history sample (stage.val + 1) wire = history sample stage.val wire := by
            have h := not_touched ((actions n)[choice stage]) (history sample stage.val) wire htouch
            rw [choice_spec] at h
            exact h
          have hcopy : assignment (bitId (tests := tests) sample stage.succ wire) =
              (Gate.copy (bitId (tests := tests) sample stage.castSucc wire)).eval assignment := by
            simp only [Gate.eval, value_bit]
            exact hkeep
          obtain ⟨lit, hl, hv⟩ := Gate.eqClauses_hold assignment _ _ hcopy body hm
          exact ⟨lit, List.mem_append_right _ hl, hv⟩
      · apply holds_flatMap
        intro id _
        unfold pairAt
        split
        · intro clause impossible
          exact (List.not_mem_nil impossible).elim
        · rename_i cmp hcmp
          apply guarded_holds
          intro chosen
          have hid : id = choice stage := by
            change assignment (pickId (tests := tests) stage id) = true at chosen
            rw [value_pick, decide_eq_true_eq] at chosen
            exact chosen
          have hact : acts stage.val = some cmp := (choice_spec stage).symm.trans
            ((congrArg (fun j : Fin (actions n).length => (actions n)[j]) hid).symm.trans hcmp)
          have applied : history sample (stage.val + 1) = applyAction (some cmp) (history sample stage.val) := by
            change applyAction (acts stage.val) (history sample stage.val) = _
            rw [hact]
          apply holds_append.mpr
          constructor <;> apply Gate.eqClauses_hold
          · simp only [value_bit, Gate.eval]
            rw [show (stage.succ : Nat) = stage.val + 1 from rfl, applied]
            have h := gate_eval (fun i : Fin n => i) (history sample stage.val) (some cmp) cmp.low
            simpa [outputGate, Gate.eval] using h.symm
          · simp only [value_bit, Gate.eval]
            rw [show (stage.succ : Nat) = stage.val + 1 from rfl, applied]
            have different : cmp.high ≠ cmp.low := fun eq => by simpa [eq] using cmp.ordered
            have h := gate_eval (fun i : Fin n => i) (history sample stage.val) (some cmp) cmp.high
            simpa [outputGate, Gate.eval, different] using h.symm

theorem sparse_satisfiable {n : Nat} (pre tail : Network n) (slots : Nat) (tests : List Nat) (width : Nat)
    (lengthBound : tail.length ≤ slots) (sorts : Sorts bitLE (pre ++ tail)) :
    ∃ a, Formula.Holds a (sparseFormula pre slots tests width) := by
  obtain ⟨_, a, _, _, h⟩ := sparse_satisfiable_with_choices pre tail slots tests width lengthBound sorts
  exact ⟨a, h⟩

theorem sparse_bound {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat)
    (unsat : Formula.Unsat (sparseFormula pre slots tests width)) :
    ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail hlen hsort
  obtain ⟨a, ha⟩ := sparse_satisfiable pre tail slots tests width hlen (sorts_nat_sorts_bits hsort)
  exact unsat a ha

end TruthHarness.Sorting.Trace
