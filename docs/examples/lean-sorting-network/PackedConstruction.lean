namespace TruthHarness.Sorting.Packed

def headBit (b : Bool) : Nat := if b then 1 else 0

theorem headBit_lt (b : Bool) : headBit b < 2 ^ 1 := by cases b <;> decide

def encode : {n : Nat} → Wires n Bool → Nat
  | 0, _ => 0
  | n + 1, v => 2 ^ 1 * encode (fun i : Fin n => v i.succ) + headBit (v 0)

theorem encode_lt {n : Nat} (v : Wires n Bool) : encode v < 2 ^ n := by
  induction n with
  | zero => change 0 < 1; decide
  | succ n ih =>
    have htail := ih (fun i : Fin n => v i.succ)
    have hhead := headBit_lt (v 0)
    change 2 * encode (fun i : Fin n => v i.succ) + headBit (v 0) < 2 ^ (n + 1)
    rw [Nat.pow_succ]
    omega

theorem word_encode {n : Nat} (v : Wires n Bool) : word (encode v) = v := by
  induction n with
  | zero => funext i; exact i.elim0
  | succ n ih =>
    funext i
    refine Fin.cases ?_ (fun j => ?_) i
    · change (2 ^ 1 * encode (fun k : Fin n => v k.succ) + headBit (v 0)).testBit 0 = v 0
      rw [Nat.testBit_two_pow_mul_add _ (headBit_lt (v 0))]
      cases v 0 <;> simp [headBit]
    · change (2 ^ 1 * encode (fun k : Fin n => v k.succ) + headBit (v 0)).testBit (j.val + 1) = v j.succ
      rw [Nat.testBit_two_pow_mul_add _ (headBit_lt (v 0))]
      have h := congrFun (ih (fun k : Fin n => v k.succ)) j
      simpa [word] using h

def basis : Nat → Nat → Nat
  | 0, _ => 0
  | n + 1, i =>
    let width := 2 ^ n
    if i = n then (2 ^ width - 1) <<< width
    else let low := basis n i
         low ||| (low <<< width)

theorem basis_outside (n i code : Nat) (outside : 2 ^ n ≤ code) :
    (basis n i).testBit code = false := by
  induction n generalizing code with
  | zero => simp [basis]
  | succ n ih =>
    have hwidth : 2 ^ n ≤ code := by rw [Nat.pow_succ] at outside; omega
    have hshift : 2 ^ n ≤ code - 2 ^ n := by rw [Nat.pow_succ] at outside; omega
    have hn : ¬code - 2 ^ n < 2 ^ n := Nat.not_lt_of_le hshift
    by_cases hi : i = n
    · simp [basis, hi, hwidth, hn]
    · simp [basis, hi, hwidth, ih code hwidth, ih (code - 2 ^ n) hshift]

theorem basis_bit (n i code : Nat) (wire : i < n) (inside : code < 2 ^ n) :
    (basis n i).testBit code = code.testBit i := by
  induction n generalizing code with
  | zero => omega
  | succ n ih =>
    by_cases high : 2 ^ n ≤ code
    · let offset := code - 2 ^ n
      have hoff : offset < 2 ^ n := by rw [Nat.pow_succ] at inside; dsimp [offset]; omega
      have hcode : code = 2 ^ n + offset := by dsimp [offset]; omega
      by_cases hi : i = n
      · subst i
        have hb : code.testBit n = true := by
          rw [hcode, Nat.testBit_two_pow_add_eq, Nat.testBit_lt_two_pow hoff]
          rfl
        simp [basis, high, ← show offset = code - 2 ^ n from rfl, hb, hoff]
      · have hint : i < n := by omega
        have hb : code.testBit i = offset.testBit i := by
          rw [hcode, Nat.testBit_two_pow_add_gt hint]
        simp [basis, hi, high, basis_outside n i code high, hb,
          ← show offset = code - 2 ^ n from rfl, ih offset hint hoff]
    · have hlow : code < 2 ^ n := by omega
      by_cases hi : i = n
      · subst i
        simp [basis, high, Nat.testBit_lt_two_pow hlow]
      · have hint : i < n := by omega
        simp [basis, hi, high, ih code hint hlow]

def project {n : Nat} (masks : Wires n Nat) (index : Nat) : Wires n Bool :=
  fun i => (masks i).testBit index

def passComparator {n : Nat} (c : Comparator n) (masks : Wires n Nat) : Wires n Nat :=
  fun i => if i = c.low then masks c.low &&& masks c.high
    else if i = c.high then masks c.low ||| masks c.high else masks i

theorem project_comparator {n : Nat} (c : Comparator n) (masks : Wires n Nat) (j : Nat) :
    project (passComparator c masks) j = c.apply bitLE (project masks j) := by
  funext i
  by_cases hl : i = c.low
  · subst i
    cases ha : (masks c.low).testBit j <;> cases hb : (masks c.high).testBit j <;>
      simp [passComparator, Comparator.apply, project, bitLE, ha, hb]
  · by_cases hh : i = c.high
    · subst i
      cases ha : (masks c.low).testBit j <;> cases hb : (masks c.high).testBit j <;>
        simp [passComparator, Comparator.apply, project, bitLE, hl, ha, hb]
    · simp [passComparator, Comparator.apply, project, hl, hh]

def passNetwork {n : Nat} : Network n → Wires n Nat → Wires n Nat
  | [], masks => masks
  | c :: rest, masks => passNetwork rest (passComparator c masks)

theorem project_network {n : Nat} (net : Network n) (masks : Wires n Nat) (j : Nat) :
    project (passNetwork net masks) j = run bitLE net (project masks j) := by
  induction net generalizing masks with
  | nil => rfl
  | cons c rest ih => rw [passNetwork, run, ih, project_comparator]

def orderedMasks {n : Nat} (masks : Wires n Nat) : Prop :=
  ∀ i j, i ≤ j → masks i &&& masks j = masks i

def orderedMaskCheck {n : Nat} (masks : Wires n Nat) : Bool :=
  (List.finRange n).all (fun i => (List.finRange n).all (fun j =>
    decide (i ≤ j → masks i &&& masks j = masks i)))

theorem orderedMasks_of_check {n : Nat} {masks : Wires n Nat} (h : orderedMaskCheck masks = true) :
    orderedMasks masks := by
  intro i j hij
  have hrow := List.all_eq_true.mp h i (by simp)
  exact of_decide_eq_true (List.all_eq_true.mp hrow j (by simp)) hij

theorem orderedMasks_bits {n : Nat} {masks : Wires n Nat} (h : orderedMasks masks) (code : Nat) :
    Sorted bitLE (project masks code) := by
  intro i j hij
  have he := congrArg (fun m : Nat => m.testBit code) (h i j hij)
  simp only [Nat.testBit_and] at he
  cases hi : (masks i).testBit code <;> cases hj : (masks j).testBit code <;>
    simp_all [project, bitLE]

theorem construction {n : Nat} (net : Network n)
    (hs : orderedMasks (passNetwork net (fun i => basis n i.val))) : Sorts Nat.le net := by
  apply zero_one (le := Nat.le) Nat.le_trans Nat.le_total
  intro bits
  let k := encode bits
  have hc : k < 2 ^ n := encode_lt bits
  have hb : project (fun i => basis n i.val) k = bits := by
    funext i
    change (basis n i.val).testBit k = bits i
    rw [basis_bit n i.val k i.isLt hc]
    exact congrFun (word_encode bits) i
  have h := orderedMasks_bits hs k
  rw [project_network, hb] at h
  exact h

end TruthHarness.Sorting.Packed
