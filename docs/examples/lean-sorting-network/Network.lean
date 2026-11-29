namespace TruthHarness.Sorting

structure Comparator (n : Nat) where
  low : Fin n
  high : Fin n
  ordered : low < high

abbrev Network (n : Nat) := List (Comparator n)
abbrev Wires (n : Nat) (α : Type) := Fin n → α

def Comparator.apply {n : Nat} {α : Type} (le : α → α → Prop)
    [DecidableRel le] (c : Comparator n) (v : Wires n α) : Wires n α :=
  fun i =>
    if le (v c.low) (v c.high) then v i
    else if i = c.low then v c.high
    else if i = c.high then v c.low
    else v i

def run {n : Nat} {α : Type} (le : α → α → Prop) [DecidableRel le] :
    Network n → Wires n α → Wires n α
  | [], v => v
  | c :: rest, v => run le rest (c.apply le v)

def Sorted {n : Nat} {α : Type} (le : α → α → Prop) (v : Wires n α) : Prop :=
  ∀ i j, i ≤ j → le (v i) (v j)

def Sorts {n : Nat} {α : Type} (le : α → α → Prop) [DecidableRel le]
    (net : Network n) : Prop :=
  ∀ v, Sorted le (run le net v)

def bitLE (a b : Bool) : Prop := a = false ∨ b = true

instance (a b : Bool) : Decidable (bitLE a b) := by
  unfold bitLE
  infer_instance

def threshold {α : Type} (le : α → α → Prop) [DecidableRel le] (pivot x : α) : Bool :=
  decide (le pivot x)

theorem threshold_monotone {α : Type} {le : α → α → Prop} [DecidableRel le]
    (trans : ∀ {a b c}, le a b → le b c → le a c) (pivot : α) {x y : α}
    (h : le x y) : bitLE (threshold le pivot x) (threshold le pivot y) := by
  by_cases hx : le pivot x
  · exact Or.inr (decide_eq_true (trans hx h))
  · exact Or.inl (decide_eq_false hx)

theorem bitLE_antisymm {x y : Bool} (hxy : bitLE x y) (hyx : bitLE y x) : x = y := by
  cases x <;> cases y <;> simp_all [bitLE]

theorem threshold_apply {n : Nat} {α : Type} {le : α → α → Prop}
    [DecidableRel le] (trans : ∀ {a b c}, le a b → le b c → le a c)
    (total : ∀ a b, le a b ∨ le b a) (pivot : α) (c : Comparator n) (v : Wires n α) :
    (fun i => threshold le pivot (c.apply le v i)) =
      c.apply bitLE (fun i => threshold le pivot (v i)) := by
  funext i
  change threshold le pivot (c.apply le v i) = c.apply bitLE (fun j => threshold le pivot (v j)) i
  by_cases hab : le (v c.low) (v c.high)
  · have h := threshold_monotone (le := le) trans pivot hab
    simp [Comparator.apply, hab, h]
  · have hba : le (v c.high) (v c.low) := (total _ _).resolve_left hab
    by_cases hb : bitLE (threshold le pivot (v c.low)) (threshold le pivot (v c.high))
    · have he := bitLE_antisymm hb (threshold_monotone (le := le) trans pivot hba)
      by_cases hi : i = c.low
      · subst i
        simp [Comparator.apply, hab, he]
      · by_cases hj : i = c.high
        · subst i
          simp [Comparator.apply, hab, hi, he]
        · simp [Comparator.apply, hab, hb, hi, hj]
    · by_cases hi : i = c.low
      · simp [Comparator.apply, hab, hb, hi]
      · by_cases hj : i = c.high
        · have hne : c.high ≠ c.low := hj ▸ hi
          simp [Comparator.apply, hab, hb, hj, hne]
        · simp [Comparator.apply, hab, hb, hi, hj]

theorem threshold_run {n : Nat} {α : Type} {le : α → α → Prop}
    [DecidableRel le] (trans : ∀ {a b c}, le a b → le b c → le a c)
    (total : ∀ a b, le a b ∨ le b a) (pivot : α) (net : Network n) (v : Wires n α) :
    (fun i => threshold le pivot (run le net v i)) =
      run bitLE net (fun i => threshold le pivot (v i)) := by
  induction net generalizing v with
  | nil => rfl
  | cons c rest ih =>
    simp only [run]
    rw [ih, threshold_apply (le := le) trans total]

theorem zero_one {n : Nat} {α : Type} {le : α → α → Prop} [DecidableRel le]
    (trans : ∀ {a b c}, le a b → le b c → le a c) (total : ∀ a b, le a b ∨ le b a)
    {net : Network n} (h : Sorts bitLE net) : Sorts le net := by
  intro v i j hij
  apply Classical.byContradiction
  intro hn
  let pivot := run le net v i
  have href : le pivot pivot := (total pivot pivot).elim id id
  have hcomm := threshold_run (le := le) trans total pivot net v
  have hsort : Sorted bitLE (fun k => threshold le pivot (run le net v k)) := by
    rw [hcomm]
    exact h _
  have hbits := hsort i j hij
  have hi : threshold le pivot (run le net v i) = true := decide_eq_true href
  have hj : threshold le pivot (run le net v j) = false := decide_eq_false hn
  simp [bitLE, hi, hj] at hbits

instance natLeDecidable : DecidableRel Nat.le := Nat.decLe

theorem sorts_nat_sorts_bits {n : Nat} {net : Network n} (h : Sorts Nat.le net) :
    Sorts bitLE net := by
  intro v
  let lift : Wires n Nat := fun i => if v i then 1 else 0
  have hbit : (fun i => threshold Nat.le 1 (lift i)) = v := by
    funext i
    change decide (1 ≤ (if v i then 1 else 0)) = v i
    cases v i <;> decide
  rw [← hbit, ← threshold_run (le := Nat.le) Nat.le_trans Nat.le_total]
  intro i j hij
  exact threshold_monotone (le := Nat.le) Nat.le_trans 1 (h lift i j hij)

end TruthHarness.Sorting
