namespace TruthHarness.Sorting.EndGame

structure RisesAt {n : Nat} (x y : Wires n Bool) (k : Fin n) : Prop where
  before : x k = false
  after : y k = true
  elsewhere : ∀ i, i ≠ k → x i = y i

theorem flipRises {n : Nat} (x : Wires n Bool) (k : Fin n) (hx : x k = false) :
    RisesAt x (fun i => if i = k then true else x i) k := by
  exact ⟨hx, by simp, fun i hi => by simp [hi]⟩

theorem lowerRises {n : Nat} (y : Wires n Bool) (k : Fin n) (hy : y k = true) :
    RisesAt (fun i => if i = k then false else y i) y k := by
  exact ⟨by simp, hy, fun i hi => by simp [hi]⟩

theorem applyLow {n : Nat} (c : Comparator n) (v : Wires n Bool) :
    c.apply bitLE v c.low = (v c.low && v c.high) := by
  cases ha : v c.low <;> cases hb : v c.high <;> simp [Comparator.apply, bitLE, ha, hb]

theorem applyHigh {n : Nat} (c : Comparator n) (v : Wires n Bool) :
    c.apply bitLE v c.high = (v c.low || v c.high) := by
  have hne : c.high ≠ c.low := by
    intro h
    have := c.ordered
    rw [h] at this
    exact Nat.lt_irrefl _ this
  cases ha : v c.low <;> cases hb : v c.high <;>
    simp [Comparator.apply, bitLE, ha, hb, hne]

theorem applyElsewhere {n : Nat} (c : Comparator n) (v : Wires n Bool) {i : Fin n}
    (hl : i ≠ c.low) (hh : i ≠ c.high) : c.apply bitLE v i = v i := by
  by_cases h : bitLE (v c.low) (v c.high) <;> simp [Comparator.apply, h, hl, hh]

theorem applyRises {n : Nat} (c : Comparator n) {x y : Wires n Bool} {k : Fin n}
    (h : RisesAt x y k) : ∃ i, RisesAt (c.apply bitLE x) (c.apply bitLE y) i := by
  have different : c.low ≠ c.high := by
    intro h
    have := c.ordered
    rw [h] at this
    exact Nat.lt_irrefl _ this
  by_cases kl : k = c.low
  · subst k
    have e := h.elsewhere c.high different.symm
    cases hb : y c.high
    · refine ⟨c.high, ?_, ?_, fun i hi => ?_⟩
      · simp [applyHigh, h.before, e, hb]
      · simp [applyHigh, h.after]
      · by_cases il : i = c.low
        · subst i
          simp [applyLow, h.before, e, hb]
        · simpa [applyElsewhere c x il hi, applyElsewhere c y il hi] using h.elsewhere i il
    · refine ⟨c.low, ?_, ?_, fun i hi => ?_⟩
      · simp [applyLow, h.before]
      · simp [applyLow, h.after, hb]
      · by_cases ih : i = c.high
        · subst i
          simp [applyHigh, h.after, e, hb]
        · simpa [applyElsewhere c x hi ih, applyElsewhere c y hi ih] using h.elsewhere i hi
  · by_cases kh : k = c.high
    · subst k
      have e := h.elsewhere c.low different
      cases hb : y c.low
      · refine ⟨c.high, ?_, ?_, fun i hi => ?_⟩
        · simp [applyHigh, h.before, e, hb]
        · simp [applyHigh, h.after]
        · by_cases il : i = c.low
          · subst i
            simp [applyLow, h.before, e, hb]
          · simpa [applyElsewhere c x il hi, applyElsewhere c y il hi] using h.elsewhere i hi
      · refine ⟨c.low, ?_, ?_, fun i hi => ?_⟩
        · simp [applyLow, h.before]
        · simp [applyLow, h.after, hb]
        · by_cases ih : i = c.high
          · subst i
            simp [applyHigh, h.after, e, hb]
          · simpa [applyElsewhere c x hi ih, applyElsewhere c y hi ih] using h.elsewhere i ih
    · have hl := h.elsewhere c.low (Ne.symm kl)
      have hh := h.elsewhere c.high (Ne.symm kh)
      refine ⟨k, ?_, ?_, fun i hi => ?_⟩
      · rw [applyElsewhere c x kl kh, h.before]
      · rw [applyElsewhere c y kl kh, h.after]
      · by_cases il : i = c.low
        · subst i
          simp [applyLow, hl, hh]
        · by_cases ih : i = c.high
          · subst i
            simp [applyHigh, hl, hh]
          · simpa [applyElsewhere c x il ih, applyElsewhere c y il ih] using h.elsewhere i hi

theorem runRises {n : Nat} (net : Network n) {x y : Wires n Bool} {k : Fin n}
    (h : RisesAt x y k) : ∃ i, RisesAt (run bitLE net x) (run bitLE net y) i := by
  induction net generalizing x y k with
  | nil => exact ⟨k, h⟩
  | cons c rest ih =>
    obtain ⟨i, hi⟩ := applyRises c h
    exact ih hi

theorem applySorted {n : Nat} (c : Comparator n) {v : Wires n Bool}
    (hs : Sorted bitLE v) : c.apply bitLE v = v := by
  funext i
  simp [Comparator.apply, hs c.low c.high (Fin.le_of_lt c.ordered)]

theorem runSorted {n : Nat} (net : Network n) {v : Wires n Bool}
    (hs : Sorted bitLE v) : run bitLE net v = v := by
  induction net with
  | nil => rfl
  | cons c rest ih => rw [run, applySorted c hs, ih]

theorem runAppend {n : Nat} (p q : Network n) (v : Wires n Bool) :
    run bitLE (p ++ q) v = run bitLE q (run bitLE p v) := by
  induction p generalizing v with
  | nil => rfl
  | cons c rest ih => exact ih (c.apply bitLE v)

theorem encodeRises {n : Nat} {x y : Wires n Bool} {k : Fin n}
    (h : RisesAt x y k) : Packed.encode y = Packed.encode x + 2 ^ k.val := by
  induction n with
  | zero => exact k.elim0
  | succ n ih =>
    revert h
    refine Fin.cases ?_ (fun j => ?_) k
    · intro h
      have ht : (fun i : Fin n => x i.succ) = (fun i : Fin n => y i.succ) := by
        funext i
        exact h.elsewhere i.succ (by intro he; have := congrArg Fin.val he; simp at this)
      simp only [Packed.encode, ht, h.before, h.after, Packed.headBit, Bool.false_eq_true,
        reduceIte, Fin.val_zero, Nat.pow_zero]
    · intro h
      have hr : RisesAt (fun i : Fin n => x i.succ) (fun i : Fin n => y i.succ) j :=
        ⟨h.before, h.after, fun i hi => h.elsewhere i.succ (by simpa using hi)⟩
      have he := ih hr
      have hh := h.elsewhere (0 : Fin (n + 1)) (by intro he; have := congrArg Fin.val he; simp at this)
      simp only [Packed.encode, he, hh, Fin.val_succ, Nat.pow_succ]
      omega

def LastZero {n : Nat} (v : Wires n Bool) (k : Fin n) : Prop :=
  v k = false ∧ ∀ i, k < i → v i = true

def FirstOne {n : Nat} (v : Wires n Bool) (k : Fin n) : Prop :=
  v k = true ∧ ∀ i, i < k → v i = false

def Active {n : Nat} (c : Comparator n) (v : Wires n Bool) : Prop :=
  v c.low = true ∧ v c.high = false

theorem falseBelow {n : Nat} {v : Wires n Bool} (hs : Sorted bitLE v)
    {i j : Fin n} (hij : i ≤ j) (hj : v j = false) : v i = false := by
  simpa [bitLE, hj] using hs i j hij

theorem trueAbove {n : Nat} {v : Wires n Bool} (hs : Sorted bitLE v)
    {i j : Fin n} (hij : i ≤ j) (hi : v i = true) : v j = true := by
  simpa [bitLE, hi] using hs i j hij

theorem findCut {n : Nat} (v : Wires n Bool) (lo hi : Fin n)
    (hl : v lo = false) (hh : v hi = true) (order : lo < hi) :
    ∃ a b : Fin n, lo ≤ a ∧ b ≤ hi ∧ a.val + 1 = b.val ∧ v a = false ∧ v b = true := by
  let prev : Fin n := ⟨hi.val - 1, by have := hi.isLt; omega⟩
  have step : prev.val + 1 = hi.val := by
    have hlt : lo.val < hi.val := order
    dsimp [prev]
    omega
  have hprev : lo ≤ prev := by
    change lo.val ≤ prev.val
    have hlt : lo.val < hi.val := order
    omega
  cases hp : v prev
  · exact ⟨prev, hi, hprev, Nat.le_refl _, step, hp, hh⟩
  · have smaller : prev < hi := by change prev.val < hi.val; omega
    have hlt : lo < prev := by
      change lo.val < prev.val
      change lo.val ≤ prev.val at hprev
      have diff : lo.val ≠ prev.val := by
        intro he
        have same : lo = prev := Fin.ext he
        rw [same, hp] at hl
        contradiction
      omega
    obtain ⟨a,b,ha,hb,hab,ha0,hb1⟩ := findCut v lo prev hl hp hlt
    exact ⟨a,b,ha,Nat.le_trans hb (Nat.le_of_lt smaller),hab,ha0,hb1⟩
termination_by hi.val
decreasing_by exact smaller

theorem interiorCut {n : Nat} (c : Comparator n) {v : Wires n Bool}
    (hs : Sorted bitLE v) (hl : v c.low = false) (hh : v c.high = true)
    (gap : c.low.val + 1 < c.high.val) :
    ∃ k, c.low < k ∧ k < c.high ∧ (LastZero v k ∨ FirstOne v k) := by
  obtain ⟨a,b,ha,hb,hab,ha0,hb1⟩ := findCut v c.low c.high hl hh c.ordered
  change c.low.val ≤ a.val at ha
  change b.val ≤ c.high.val at hb
  by_cases same : a = c.low
  · refine ⟨b, ?_, ?_, Or.inr ⟨hb1, ?_⟩⟩
    · change c.low.val < b.val
      rw [same] at hab
      omega
    · change b.val < c.high.val
      rw [same] at hab
      omega
    · intro i hi
      apply falseBelow hs _ ha0
      change i.val ≤ a.val
      change i.val < b.val at hi
      omega
  · refine ⟨a, ?_, ?_, Or.inl ⟨ha0, ?_⟩⟩
    · change c.low.val < a.val
      have hne : a.val ≠ c.low.val := fun h => same (Fin.ext h)
      omega
    · change a.val < c.high.val
      omega
    · intro i hi
      apply trueAbove hs _ hb1
      change b.val ≤ i.val
      change a.val < i.val at hi
      omega

theorem lastZeroRises {n : Nat} {x y : Wires n Bool} {k j : Fin n}
    (h : RisesAt x y j) (sx : Sorted bitLE x) (sy : Sorted bitLE y)
    (cut : LastZero x k) : j = k ∧ FirstOne y k := by
  have le : j ≤ k := by
    change j.val ≤ k.val
    apply Classical.byContradiction
    intro hn
    have hj : k < j := by change k.val < j.val; omega
    have ht := cut.2 j hj
    rw [h.before] at ht
    contradiction
  have same : j = k := by
    apply Classical.byContradiction
    intro hn
    have he := h.elsewhere k (Ne.symm hn)
    have ht := trueAbove sy le h.after
    rw [cut.1, ht] at he
    contradiction
  subst j
  exact ⟨rfl, h.after, fun i hi =>
    (h.elsewhere i (fun he => by rw [he] at hi; exact Nat.lt_irrefl _ hi)).symm.trans
      (falseBelow sx (Fin.le_of_lt hi) cut.1)⟩

theorem firstOneLowers {n : Nat} {x y : Wires n Bool} {k j : Fin n}
    (h : RisesAt x y j) (sx : Sorted bitLE x) (sy : Sorted bitLE y)
    (cut : FirstOne y k) : j = k ∧ LastZero x k := by
  have le : k ≤ j := by
    change k.val ≤ j.val
    apply Classical.byContradiction
    intro hn
    have hj : j < k := by change j.val < k.val; omega
    have ht := cut.2 j hj
    rw [h.after] at ht
    contradiction
  have same : j = k := by
    apply Classical.byContradiction
    intro hn
    have he := h.elsewhere k (Ne.symm hn)
    have hf := falseBelow sx le h.before
    rw [hf, cut.1] at he
    contradiction
  subst j
  exact ⟨rfl, h.before, fun i hi =>
    (h.elsewhere i (fun he => by rw [he] at hi; exact Nat.lt_irrefl _ hi)).trans
      (trueAbove sy (Fin.le_of_lt hi) cut.1)⟩

theorem runLast {n : Nat} (p : Network n) (c : Comparator n) (v : Wires n Bool) :
    run bitLE (p ++ [c]) v = c.apply bitLE (run bitLE p v) := by
  rw [runAppend]
  rfl

theorem activeUnchangedAtInteriorRise {n : Nat} (p : Network n) (c : Comparator n)
    {x y : Wires n Bool} {i k : Fin n} (rise : RisesAt x y i)
    (out : RisesAt (run bitLE (p ++ [c]) x) (run bitLE (p ++ [c]) y) k)
    (hl : c.low < k) (hh : k < c.high) :
    Active c (run bitLE p x) ↔ Active c (run bitLE p y) := by
  have el : k ≠ c.low := by
    intro he
    rw [he] at hl
    exact Nat.lt_irrefl _ hl
  have eh : k ≠ c.high := by
    intro he
    rw [he] at hh
    exact Nat.lt_irrefl _ hh
  obtain ⟨j, hj⟩ := runRises p rise
  have hx := out.before
  have hy := out.after
  rw [runLast, applyElsewhere c _ el eh] at hx hy
  have same : j = k := by
    apply Classical.byContradiction
    intro hn
    have he := hj.elsewhere k (Ne.symm hn)
    rw [hx, hy] at he
    contradiction
  subst j
  unfold Active
  rw [hj.elsewhere c.low (Ne.symm el), hj.elsewhere c.high (Ne.symm eh)]

theorem raisePreservesActive {n : Nat} (p : Network n) (c : Comparator n)
    (hs : Sorts bitLE (p ++ [c])) {x y : Wires n Bool} {i k : Fin n}
    (rise : RisesAt x y i) (hl : c.low < k) (hh : k < c.high)
    (active : Active c (run bitLE p x)) (cut : LastZero (run bitLE (p ++ [c]) x) k) :
    Active c (run bitLE p y) ∧ FirstOne (run bitLE (p ++ [c]) y) k := by
  obtain ⟨j, hj⟩ := runRises (p ++ [c]) rise
  obtain ⟨rfl, hcut⟩ := lastZeroRises hj (hs x) (hs y) cut
  exact ⟨(activeUnchangedAtInteriorRise p c rise hj hl hh).mp active, hcut⟩

theorem lowerPreservesActive {n : Nat} (p : Network n) (c : Comparator n)
    (hs : Sorts bitLE (p ++ [c])) {x y : Wires n Bool} {i k : Fin n}
    (rise : RisesAt x y i) (hl : c.low < k) (hh : k < c.high)
    (active : Active c (run bitLE p y)) (cut : FirstOne (run bitLE (p ++ [c]) y) k) :
    Active c (run bitLE p x) ∧ LastZero (run bitLE (p ++ [c]) x) k := by
  obtain ⟨j, hj⟩ := runRises (p ++ [c]) rise
  obtain ⟨rfl, hcut⟩ := firstOneLowers hj (hs x) (hs y) cut
  exact ⟨(activeUnchangedAtInteriorRise p c rise hj hl hh).mpr active, hcut⟩

theorem activeImpliesInputInversion {n : Nat} (p : Network n) (c : Comparator n)
    {x : Wires n Bool} (active : Active c (run bitLE p x)) :
    ∃ a b : Fin n, a < b ∧ x a = true ∧ x b = false := by
  apply Classical.byContradiction
  intro h
  have hs : Sorted bitLE x := by
    intro a b hab
    by_cases ha : x a = false
    · exact Or.inl ha
    · have ha1 : x a = true := by cases hx : x a <;> simp_all
      by_cases hb : x b = true
      · exact Or.inr hb
      · have hb0 : x b = false := by cases hx : x b <;> simp_all
        have hne : a.val ≠ b.val := by
          intro he
          have same : a = b := Fin.ext he
          rw [same, hb0] at ha1
          contradiction
        have hab' : a.val ≤ b.val := hab
        have hab'' : a < b := by change a.val < b.val; omega
        exact False.elim (h ⟨a,b,hab'',ha1,hb0⟩)
  have hactive := active
  rw [runSorted p hs] at hactive
  have he := hs c.low c.high (Fin.le_of_lt c.ordered)
  simp [bitLE, hactive.1, hactive.2] at he

theorem improveActiveInput {n : Nat} (p : Network n) (c : Comparator n)
    (hs : Sorts bitLE (p ++ [c])) {x : Wires n Bool} {k : Fin n}
    (hl : c.low < k) (hh : k < c.high) (active : Active c (run bitLE p x))
    (cut : LastZero (run bitLE (p ++ [c]) x) k ∨ FirstOne (run bitLE (p ++ [c]) x) k) :
    ∃ y : Wires n Bool, Packed.encode x < Packed.encode y ∧ Active c (run bitLE p y) ∧
      (LastZero (run bitLE (p ++ [c]) y) k ∨ FirstOne (run bitLE (p ++ [c]) y) k) := by
  obtain ⟨a,b,hab,ha,hb⟩ := activeImpliesInputInversion p c active
  have different : a ≠ b := by
    intro he
    rw [he] at hab
    exact Nat.lt_irrefl _ hab
  have hab' : a.val < b.val := hab
  have power : 2 ^ a.val < 2 ^ b.val := Nat.pow_lt_pow_right (by decide) hab'
  rcases cut with hz | ho
  · let up : Wires n Bool := fun i => if i = b then true else x i
    have r1 : RisesAt x up b := flipRises x b hb
    obtain ⟨ac1, cut1⟩ := raisePreservesActive p c hs r1 hl hh active hz
    let y : Wires n Bool := fun i => if i = a then false else up i
    have au : up a = true := by simp [up, different, ha]
    have r2 : RisesAt y up a := lowerRises up a au
    obtain ⟨ac2, cut2⟩ := lowerPreservesActive p c hs r2 hl hh ac1 cut1
    have e1 := encodeRises r1
    have e2 := encodeRises r2
    exact ⟨y, by omega, ac2, Or.inl cut2⟩
  · let down : Wires n Bool := fun i => if i = a then false else x i
    have r1 : RisesAt down x a := lowerRises x a ha
    obtain ⟨ac1, cut1⟩ := lowerPreservesActive p c hs r1 hl hh active ho
    let y : Wires n Bool := fun i => if i = b then true else down i
    have bd : down b = false := by simp [down, Ne.symm different, hb]
    have r2 : RisesAt down y b := flipRises down b bd
    obtain ⟨ac2, cut2⟩ := raisePreservesActive p c hs r2 hl hh ac1 cut1
    have e1 := encodeRises r1
    have e2 := encodeRises r2
    exact ⟨y, by omega, ac2, Or.inr cut2⟩

theorem noActiveInteriorCut {n : Nat} (p : Network n) (c : Comparator n)
    (hs : Sorts bitLE (p ++ [c])) (x : Wires n Bool) (k : Fin n)
    (hl : c.low < k) (hh : k < c.high) (active : Active c (run bitLE p x))
    (cut : LastZero (run bitLE (p ++ [c]) x) k ∨ FirstOne (run bitLE (p ++ [c]) x) k) :
    False := by
  obtain ⟨y, grows, active', cut'⟩ := improveActiveInput p c hs hl hh active cut
  exact noActiveInteriorCut p c hs y k hl hh active' cut'
termination_by 2 ^ n - Packed.encode x
decreasing_by
  have cap := Packed.encode_lt y
  omega

theorem removeFinalNonadjacent {n : Nat} (p : Network n) (c : Comparator n)
    (gap : c.low.val + 1 < c.high.val) (hs : Sorts bitLE (p ++ [c])) : Sorts bitLE p := by
  intro x
  have notActive : ¬ Active c (run bitLE p x) := by
    intro h
    have lo : run bitLE (p ++ [c]) x c.low = false := by
      rw [runLast, applyLow, h.1, h.2]
      rfl
    have hi : run bitLE (p ++ [c]) x c.high = true := by
      rw [runLast, applyHigh, h.1, h.2]
      rfl
    obtain ⟨k, hl, hh, cut⟩ := interiorCut c (hs x) lo hi gap
    exact noActiveInteriorCut p c hs x k hl hh h cut
  have ordered : bitLE (run bitLE p x c.low) (run bitLE p x c.high) := by
    cases ha : run bitLE p x c.low <;> cases hb : run bitLE p x c.high <;>
      simp_all [bitLE, Active]
  have hsort := hs x
  rw [runLast] at hsort
  have fixed : c.apply bitLE (run bitLE p x) = run bitLE p x := by
    funext i
    simp [Comparator.apply, ordered]
  simpa [fixed] using hsort

theorem removeFinalNonadjacentNat {n : Nat} (p : Network n) (c : Comparator n)
    (gap : c.low.val + 1 < c.high.val) (hs : Sorts Nat.le (p ++ [c])) : Sorts Nat.le p :=
  zero_one (le := Nat.le) Nat.le_trans Nat.le_total
    (removeFinalNonadjacent p c gap (sorts_nat_sorts_bits hs))

theorem normalizeFinalSlot {n : Nat} (pre tail : Network n) (slots : Nat)
    (hlen : tail.length ≤ slots) (hs : Sorts bitLE (pre ++ tail)) :
    ∃ shorter : Network n, shorter.length ≤ slots ∧ Sorts bitLE (pre ++ shorter) ∧
      ∀ stage : Fin slots, stage.val + 1 = slots → ∀ c : Comparator n,
        shorter[stage.val]? = some c → c.low.val + 1 = c.high.val := by
  cases hrev : tail.reverse with
  | nil =>
    have he : tail = [] := by simpa using congrArg List.reverse hrev
    subst tail
    exact ⟨[], hlen, hs, by simp⟩
  | cons last rest =>
    have he : tail = rest.reverse ++ [last] := by
      simpa using congrArg List.reverse hrev
    subst tail
    have hsize : rest.reverse.length + 1 ≤ slots := by simpa using hlen
    by_cases gap : last.low.val + 1 < last.high.val
    · have hs' : Sorts bitLE ((pre ++ rest.reverse) ++ [last]) := by
        simpa [List.append_assoc] using hs
      refine ⟨rest.reverse, by omega, removeFinalNonadjacent _ last gap hs', ?_⟩
      intro stage hfinal cmp hmatch
      have absent : rest.reverse.length ≤ stage.val := by omega
      rw [List.getElem?_eq_none absent] at hmatch
      contradiction
    · refine ⟨rest.reverse ++ [last], hlen, hs, ?_⟩
      intro stage hfinal cmp hmatch
      have goesRight : rest.reverse.length ≤ stage.val := by omega
      have idx : stage.val - rest.reverse.length = 0 := by
        apply Classical.byContradiction
        intro notZero
        have hasNone : (rest.reverse ++ [last]).length ≤ stage.val := by
          simp only [List.length_append, List.length_cons, List.length_nil]
          omega
        rw [List.getElem?_eq_none hasNone] at hmatch
        contradiction
      rw [List.getElem?_append_right goesRight, idx] at hmatch
      have same : last = cmp := Option.some.inj hmatch
      have ordered : last.low.val < last.high.val := last.ordered
      rw [← same]
      omega

end TruthHarness.Sorting.EndGame