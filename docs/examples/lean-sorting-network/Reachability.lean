namespace TruthHarness.Sorting.Compact

open TruthHarness.Rup

abbrev State := List Nat
abbrev Layer := List State

def inverted {n : Nat} (c : Comparator n) (code : Nat) : Bool :=
  code.testBit c.low.val && !code.testBit c.high.val

def applyWord {n : Nat} (c : Comparator n) (code : Nat) : Nat :=
  if inverted c code then
    code ^^^ (2 ^ c.low.val ||| 2 ^ c.high.val)
  else code

theorem applyWord_correct {n : Nat} (c : Comparator n) (code : Nat) :
    word (applyWord c code) = c.apply bitLE (word code) := by
  funext i
  have hd : c.low.val ≠ c.high.val := Nat.ne_of_lt c.ordered
  cases hl : code.testBit c.low.val <;> cases hh : code.testBit c.high.val
  · simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh]
  · simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh]
  · by_cases hi : i = c.low
    · subst i
      simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh, hd.symm]
    · by_cases hj : i = c.high
      · subst i
        simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh, hi, hd]
      · have hd₁ : c.low.val ≠ i.val := fun eq => hi (Fin.ext eq.symm)
        have hd₂ : c.high.val ≠ i.val := fun eq => hj (Fin.ext eq.symm)
        simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh, hi, hj, hd₁, hd₂]
  · simp [applyWord, inverted, Comparator.apply, word, bitLE, hl, hh]

def runWords {n : Nat} : Network n → Nat → Nat
  | [], code => code
  | cmp :: rest, code => runWords rest (applyWord cmp code)

theorem runWords_correct {n : Nat} (net : Network n) (code : Nat) :
    word (runWords net code) = run bitLE net (word code) := by
  induction net generalizing code with
  | nil => rfl
  | cons cmp rest ih => rw [runWords, run, ih, applyWord_correct]

theorem runWords_append {n : Nat} (front tail : Network n) (code : Nat) :
    runWords (front ++ tail) code = runWords tail (runWords front code) := by
  induction front generalizing code with
  | nil => rfl
  | cons cmp rest ih => simpa [runWords] using ih (applyWord cmp code)

def applyOption {n : Nat} (c : Option (Comparator n)) (s : State) : State :=
  match c with
  | none => s
  | some cmp => s.map (applyWord cmp)

def passingWord (n code : Nat) : Bool :=
  (List.finRange n).all (fun i =>
    if hi : i.val + 1 < n then decide (bitLE (word code i) (word code ⟨i.val + 1, hi⟩)) else true)

theorem passingWord_of_sorted {n code : Nat} (hs : Sorted bitLE (word (n := n) code)) :
    passingWord n code = true := by
  rw [passingWord, List.all_eq_true]
  intro i _
  split
  · rename_i hi
    exact decide_eq_true (hs i ⟨i.val + 1, hi⟩ (Nat.le_succ i.val))
  · rfl

def passingState (n : Nat) (s : State) : Bool := s.all (passingWord n)

def checkedMove {n : Nat} (s : State) (next : Layer) : Option (Comparator n) → Bool
  | none => true
  | some c => if s.any (inverted c) then decide (s.map (applyWord c) ∈ next) else true

def coveredRow (n : Nat) (s : State) (next : Layer) : Bool :=
  decide (s ∈ next) && (actions n).all (checkedMove s next)

def covered (n : Nat) (now next : Layer) : Bool :=
  now.all (fun s => coveredRow n s next)

theorem covered_append (n : Nat) (a b next : Layer) :
    covered n (a ++ b) next = (covered n a next && covered n b next) := by
  simp [covered, List.all_append]

def closedLayers (n : Nat) (now : Layer) : List Layer → Bool
  | [] => true
  | next :: more => covered n now next && closedLayers n next more

def terminal (now : Layer) : List Layer → Layer
  | [] => now
  | next :: more => terminal next more

def terminalFormula (n : Nat) (states : Layer) : Formula :=
  choiceClause states.length :: forbidden states (passingState n)

theorem unchanged {n : Nat} (c : Comparator n) (s : State)
    (h : s.any (inverted c) = false) : s.map (applyWord c) = s := by
  induction s with
  | nil => rfl
  | cons value rest ih =>
    simp only [List.any_cons, Bool.or_eq_false_iff] at h
    rw [List.map_cons, ih h.2]
    simp [applyWord, h.1]

theorem coverage_step {n : Nat} {now next : Layer} {s : State} (h : covered n now next = true)
    (member : s ∈ now) (c : Option (Comparator n)) : applyOption c s ∈ next := by
  have hr := List.all_eq_true.mp h s member
  simp only [coveredRow, Bool.and_eq_true, decide_eq_true_eq] at hr
  obtain ⟨same, all⟩ := hr
  cases c with
  | none => exact same
  | some cmp =>
    have hp := List.all_eq_true.mp all (some cmp) (action_mem (some cmp))
    cases ht : s.any (inverted cmp) with
    | false => simpa [applyOption, unchanged cmp s ht] using same
    | true => simpa [checkedMove, applyOption, ht] using hp

theorem reaches_terminal {n : Nat} (levels : List Layer) {now : Layer} {s : State}
    (h : closedLayers n now levels = true) (member : s ∈ now)
    (tail : Network n) (budget : tail.length ≤ levels.length) :
    s.map (runWords tail) ∈ terminal now levels := by
  induction levels generalizing now s tail with
  | nil =>
    have hlen : tail.length = 0 := Nat.eq_zero_of_le_zero budget
    have ht : tail = [] := List.length_eq_zero_iff.mp hlen
    subst tail
    simpa [runWords, terminal] using member
  | cons next more ih =>
    simp only [closedLayers, Bool.and_eq_true] at h
    obtain ⟨closed, rest⟩ := h
    cases tail with
    | nil => exact ih rest (coverage_step closed member none) [] (by simp)
    | cons cmp rem =>
      have hn : rem.length ≤ more.length := Nat.le_of_succ_le_succ budget
      simpa only [terminal, applyOption, List.map_map, Function.comp_def, runWords] using
        ih rest (coverage_step closed member (some cmp)) rem hn

theorem lower_bound {n : Nat} (front : Network n) (tests : List Nat) (levels : List Layer)
    (h : closedLayers n [tests.map (runWords front)] levels = true)
    (unsat : Formula.Unsat (terminalFormula n (terminal [tests.map (runWords front)] levels))) :
    ∀ tail : Network n, tail.length ≤ levels.length → ¬ Sorts Nat.le (front ++ tail) := by
  intro tail budget sorts
  have bits := sorts_nat_sorts_bits sorts
  have hm := reaches_terminal levels h (List.mem_cons_self ..) tail budget
  have ht : passingState n ((tests.map (runWords front)).map (runWords tail)) = true := by
    unfold passingState
    rw [List.all_eq_true]
    intro result hm
    obtain ⟨mid, hmid, rfl⟩ := List.mem_map.mp hm
    have observed : ∃ code ∈ tests, runWords front code = mid := List.mem_map.mp hmid
    obtain ⟨code, _, eq⟩ := observed
    rw [← eq]
    apply passingWord_of_sorted
    rw [← runWords_append, runWords_correct]
    exact bits (word code)
  obtain ⟨i, hindex, eq⟩ := List.getElem_of_mem hm
  apply unsat _ (choice_holds _ (passingState n) ⟨i, hindex⟩ ?_)
  change passingState n (terminal [tests.map (runWords front)] levels)[i] = true
  rw [eq]
  exact ht

end TruthHarness.Sorting.Compact
