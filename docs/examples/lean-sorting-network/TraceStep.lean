namespace TruthHarness.Sorting.Trace

def applyAction {n : Nat} (c : Option (Comparator n)) (v : Wires n Bool) : Wires n Bool :=
  match c with
  | none => v
  | some cmp => cmp.apply bitLE v

def trace {n : Nat} (acts : Nat → Option (Comparator n)) (input : Wires n Bool) :
    Nat → Wires n Bool
  | 0 => input
  | stage + 1 => applyAction (acts stage) (trace acts input stage)

theorem trace_shift {n : Nat} (acts : Nat → Option (Comparator n)) (input : Wires n Bool)
    (stage : Nat) : trace acts input (stage + 1) =
      trace (fun i => acts (i + 1)) (applyAction (acts 0) input) stage := by
  induction stage with
  | zero => rfl
  | succ stage ih =>
    change applyAction (acts (stage + 1)) (trace acts input (stage + 1)) =
      applyAction (acts (stage + 1)) (trace (fun i => acts (i + 1)) (applyAction (acts 0) input) stage)
    rw [ih]

theorem trace_none {n : Nat} (input : Wires n Bool) (stage : Nat) :
    trace (fun _ => none) input stage = input := by
  induction stage with
  | zero => rfl
  | succ stage ih => simpa [trace, applyAction] using ih

theorem padded_trace {n : Nat} (tail : Network n) (input : Wires n Bool) (slots : Nat)
    (h : tail.length ≤ slots) :
    trace (fun stage => tail[stage]?) input slots = run bitLE tail input := by
  induction slots generalizing tail input with
  | zero =>
    cases tail with
    | nil => rfl
    | cons a as => simp at h
  | succ slots ih =>
    rw [trace_shift]
    cases tail with
    | nil => simpa [List.getElem?_nil, applyAction, run] using trace_none input slots
    | cons a as =>
      simp only [List.length_cons] at h
      have hlen : as.length ≤ slots := Nat.le_of_succ_le_succ h
      change trace (fun stage => as[stage]?) (a.apply bitLE input) slots =
        run bitLE as (a.apply bitLE input)
      exact ih as _ hlen

theorem run_append {n : Nat} (net tail : Network n) (input : Wires n Bool) :
    run bitLE (net ++ tail) input = run bitLE tail (run bitLE net input) := by
  induction net generalizing input with
  | nil => rfl
  | cons act net ih => simpa [run] using ih (act.apply bitLE input)

inductive Gate (α : Type) where
  | copy : α → Gate α
  | both : α → α → Gate α
  | either : α → α → Gate α

def Gate.eval {α : Type} (value : α → Bool) : Gate α → Bool
  | .copy x => value x
  | .both x y => value x && value y
  | .either x y => value x || value y

def outputGate {n : Nat} {α : Type} (wire : Fin n → α) (c : Option (Comparator n))
    (i : Fin n) : Gate α :=
  match c with
  | none => .copy (wire i)
  | some cmp =>
    if i = cmp.low then .both (wire cmp.low) (wire cmp.high)
    else if i = cmp.high then .either (wire cmp.low) (wire cmp.high)
    else .copy (wire i)

theorem gate_eval {n : Nat} {α : Type} (wire : Fin n → α) (value : α → Bool)
    (c : Option (Comparator n)) (i : Fin n) :
    (outputGate wire c i).eval value = applyAction c (fun j => value (wire j)) i := by
  cases c with
  | none => rfl
  | some cmp =>
    by_cases hl : i = cmp.low
    · subst i
      cases ha : value (wire cmp.low) <;> cases hb : value (wire cmp.high) <;>
        simp [outputGate, Gate.eval, applyAction, Comparator.apply, bitLE, ha, hb]
    · by_cases hh : i = cmp.high
      · subst i
        cases ha : value (wire cmp.low) <;> cases hb : value (wire cmp.high) <;>
          simp [outputGate, Gate.eval, applyAction, Comparator.apply, bitLE, hl, ha, hb]
      · simp [outputGate, Gate.eval, applyAction, Comparator.apply, hl, hh]

end TruthHarness.Sorting.Trace
