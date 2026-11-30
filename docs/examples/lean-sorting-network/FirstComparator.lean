namespace TruthHarness.Sorting.FirstComparator

open TruthHarness.Sorting.EndGame

structure WirePerm (n : Nat) where
  f : Fin n → Fin n
  inv : Fin n → Fin n
  inv_f : ∀ i, inv (f i) = i
  f_inv : ∀ i, f (inv i) = i

theorem WirePerm.inj {n : Nat} (p : WirePerm n) {i j : Fin n} (h : p.f i = p.f j) : i = j := by
  have hh := congrArg p.inv h
  simpa [p.inv_f] using hh

def identity {n : Nat} : WirePerm n := ⟨id, id, fun _ => rfl, fun _ => rfl⟩

def followedBy {n : Nat} (p q : WirePerm n) : WirePerm n where
  f i := q.f (p.f i)
  inv i := p.inv (q.inv i)
  inv_f i := by simp [p.inv_f, q.inv_f]
  f_inv i := by simp [p.f_inv, q.f_inv]

def swapMap {n : Nat} (a b : Fin n) (i : Fin n) : Fin n :=
  if i = a then b else if i = b then a else i

theorem swapInv {n : Nat} (a b i : Fin n) : swapMap a b (swapMap a b i) = i := by
  by_cases same : a = b
  · subst b
    by_cases eq : i = a <;> simp [swapMap, eq]
  · by_cases ha : i = a
    · subst i
      simp [swapMap, Ne.symm same]
    · by_cases hb : i = b
      · subst i
        simp [swapMap, ha]
      · simp [swapMap, ha, hb]

def swap {n : Nat} (a b : Fin n) : WirePerm n :=
  ⟨swapMap a b, swapMap a b, swapInv a b, swapInv a b⟩

def permute {n : Nat} (p : WirePerm n) (v : Wires n Bool) : Wires n Bool :=
  fun i => v (p.f i)

structure Directed (n : Nat) where
  first : Fin n
  second : Fin n
  different : first ≠ second

def Directed.apply {n : Nat} (d : Directed n) (v : Wires n Bool) : Wires n Bool :=
  fun i => if i = d.first then v d.first && v d.second
    else if i = d.second then v d.first || v d.second else v i

def ofComparator {n : Nat} (c : Comparator n) : Directed n where
  first := c.low
  second := c.high
  different e := by
    have h := c.ordered
    rw [e] at h
    exact Nat.lt_irrefl _ h

theorem ofComparator_apply {n : Nat} (c : Comparator n) (v : Wires n Bool) :
    (ofComparator c).apply v = c.apply bitLE v := by
  funext i
  have different := (ofComparator c).different
  change c.low ≠ c.high at different
  by_cases lo : i = c.low
  · subst i; simp [Directed.apply, ofComparator, applyLow]
  · by_cases hi : i = c.high
    · subst i; simp [Directed.apply, ofComparator, Ne.symm different, applyHigh]
    · simp [Directed.apply, ofComparator, lo, hi, applyElsewhere c v lo hi]

def runDirected {n : Nat} : List (Directed n) → Wires n Bool → Wires n Bool
  | [], v => v
  | d :: rest, v => runDirected rest (d.apply v)

theorem runDirected_standard {n : Nat} (net : Network n) (v : Wires n Bool) :
    runDirected (net.map ofComparator) v = run bitLE net v := by
  induction net generalizing v with
  | nil => rfl
  | cons c rest ih => simp [runDirected, ofComparator_apply, run, ih]

def rename {n : Nat} (p : WirePerm n) (d : Directed n) : Directed n :=
  ⟨p.f d.first, p.f d.second, fun equal => d.different (p.inj equal)⟩

theorem rename_apply {n : Nat} (p : WirePerm n) (d : Directed n) (v : Wires n Bool) :
    permute p ((rename p d).apply v) = d.apply (permute p v) := by
  funext i
  have eq (j : Fin n) : (p.f i = p.f j) ↔ i = j := ⟨p.inj, congrArg p.f⟩
  simp [permute, rename, Directed.apply, eq]

theorem rename_run {n : Nat} (p : WirePerm n) (net : List (Directed n)) (v : Wires n Bool) :
    permute p (runDirected (net.map (rename p)) v) = runDirected net (permute p v) := by
  induction net generalizing v with
  | nil => rfl
  | cons c rest ih =>
    simp only [List.map_cons, runDirected]
    rw [ih, rename_apply]

theorem reverse_apply {n : Nat} (d : Directed n) (back : d.second < d.first) (v : Wires n Bool) :
    d.apply v = permute (swap d.first d.second)
      ((⟨d.second, d.first, back⟩ : Comparator n).apply bitLE v) := by
  let c : Comparator n := ⟨d.second, d.first, back⟩
  change d.apply v = permute (swap d.first d.second) (c.apply bitLE v)
  funext i
  by_cases first : i = d.first
  · subst i
    have low := applyLow c v
    change c.apply bitLE v d.second = _ at low
    simp [Directed.apply, permute, swap, swapMap, low, c, Bool.and_comm]
  · by_cases second : i = d.second
    · subst i
      have high := applyHigh c v
      change c.apply bitLE v d.first = _ at high
      simp [Directed.apply, permute, swap, swapMap, Ne.symm d.different, high, c, Bool.or_comm]
    · have notLow : i ≠ c.low := second
      have notHigh : i ≠ c.high := first
      simp [Directed.apply, permute, swap, swapMap, first, second, applyElsewhere c v notLow notHigh]

theorem standardize {n : Nat} (net : List (Directed n)) :
    ∃ standard : Network n, ∃ p : WirePerm n, standard.length = net.length ∧
      ∀ v, runDirected net v = permute p (run bitLE standard v) := by
  cases net with
  | nil => exact ⟨[], identity, rfl, fun _ => rfl⟩
  | cons d rest =>
    by_cases ordered : d.first < d.second
    · let c : Comparator n := ⟨d.first, d.second, ordered⟩
      have directed : ofComparator c = d := by cases d; rfl
      obtain ⟨remainder, p, count, all⟩ := standardize rest
      refine ⟨c :: remainder, p, by simp [count], fun v => ?_⟩
      rw [runDirected, run, ← directed, ofComparator_apply, all]
    · have distinct : d.first.val ≠ d.second.val := fun e => d.different (Fin.ext e)
      have notUp : ¬d.first.val < d.second.val := ordered
      have back : d.second < d.first := by change d.second.val < d.first.val; omega
      let c : Comparator n := ⟨d.second, d.first, back⟩
      let q := swap d.first d.second
      obtain ⟨remainder, p, count, all⟩ := standardize (rest.map (rename q))
      refine ⟨c :: remainder, followedBy q p, by simp at count; simp [count], fun v => ?_⟩
      change runDirected rest (d.apply v) = _
      rw [reverse_apply d back]
      change runDirected rest (permute q (c.apply bitLE v)) = _
      rw [← rename_run q rest, all]
      rfl
termination_by net.length
decreasing_by all_goals simp

theorem mapPair {n : Nat} (a b first second : Fin n) (ab : a ≠ b) (fs : first ≠ second) :
    ∃ p : WirePerm n, p.f a = first ∧ p.f b = second := by
  let initial := swap a first
  have goesFirst : initial.f a = first := by simp [initial, swap, swapMap]
  have bNotFirst : initial.f b ≠ first := by
    intro h
    exact ab (initial.inj (goesFirst.trans h.symm))
  let moveSecond := swap (initial.f b) second
  have keepsFirst : moveSecond.f first = first := by
    simp [moveSecond, swap, swapMap, Ne.symm bNotFirst, fs]
  have goesSecond : moveSecond.f (initial.f b) = second := by
    simp [moveSecond, swap, swapMap]
  exact ⟨followedBy initial moveSecond, by change moveSecond.f (initial.f a) = first; rw [goesFirst, keepsFirst],
    goesSecond⟩

theorem sortsFromPermutation {n : Nat} (net : Network n) (p : WirePerm n)
    (ordered : ∀ v, Sorted bitLE (permute p (run bitLE net v))) : Sorts bitLE net := by
  have monotone (i j : Fin n) (hij : i ≤ j) : p.f i ≤ p.f j := by
    let bits : Wires n Bool := fun k => decide ((p.f i).val ≤ k.val)
    have sorted : Sorted bitLE bits := by
      intro low high lh
      by_cases hlo : (p.f i).val ≤ low.val
      · have hhi : (p.f i).val ≤ high.val := Nat.le_trans hlo lh
        exact Or.inr (decide_eq_true hhi)
      · exact Or.inl (decide_eq_false hlo)
    have h := ordered bits
    rw [runSorted net sorted] at h
    have sortedTwo := h i j hij
    change bitLE (bits (p.f i)) (bits (p.f j)) at sortedTwo
    change (p.f i).val ≤ (p.f j).val
    simpa [bits, bitLE] using sortedTwo
  intro v a b order
  have inverseOrder : p.inv a ≤ p.inv b := by
    apply Classical.byContradiction
    intro wrong
    have wrongNat : ¬(p.inv a).val ≤ (p.inv b).val := wrong
    have reverse : p.inv b ≤ p.inv a := by change (p.inv b).val ≤ (p.inv a).val; omega
    have reverseValues := monotone _ _ reverse
    rw [p.f_inv, p.f_inv] at reverseValues
    have equal : a = b := Fin.ext (Nat.le_antisymm order reverseValues)
    exact wrong (by rw [equal]; exact Nat.le_refl _)
  have h := ordered v (p.inv a) (p.inv b) inverseOrder
  simpa [permute, p.f_inv] using h

theorem normalizeFirst {n : Nat} (seed first : Comparator n) (tail : Network n)
    (sorts : Sorts bitLE (first :: tail)) :
    ∃ better : Network n, better.length = tail.length ∧ Sorts bitLE (seed :: better) := by
  obtain ⟨q, lo, hi⟩ := mapPair first.low first.high seed.low seed.high
    (ofComparator first).different (ofComparator seed).different
  have head : rename q (ofComparator first) = ofComparator seed := by
    change q.f first.low = seed.low at lo
    change q.f first.high = seed.high at hi
    cases seed
    simp_all [rename, ofComparator]
  let renamedTail := (tail.map ofComparator).map (rename q)
  obtain ⟨better, p, length, correct⟩ := standardize renamedTail
  refine ⟨better, by simpa [renamedTail] using length, ?_⟩
  apply sortsFromPermutation (seed :: better) (followedBy q p)
  intro v
  have original := sorts (permute q v)
  have comparison := rename_run q ((first :: tail).map ofComparator) v
  rw [runDirected_standard] at comparison
  change permute q (runDirected renamedTail ((rename q (ofComparator first)).apply v)) = _ at comparison
  rw [head, ofComparator_apply, correct] at comparison
  change Sorted bitLE (permute q (permute p (run bitLE better (seed.apply bitLE v))))
  exact comparison ▸ original

theorem emptyNetworkFails {n : Nat} (seed : Comparator n) : ¬Sorts bitLE ([] : Network n) := by
  intro sorts
  let bits : Wires n Bool := fun i => decide (i = seed.low)
  have h := sorts bits seed.low seed.high (Fin.le_of_lt seed.ordered)
  have distinct : seed.high ≠ seed.low := Ne.symm (ofComparator seed).different
  change bitLE (bits seed.low) (bits seed.high) at h
  simp [bits, bitLE, distinct] at h

end TruthHarness.Sorting.FirstComparator