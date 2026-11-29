namespace TruthHarness.Sorting.Trace

theorem pack_lt {size radix outer : Nat} (inner : Fin radix) (h : outer < size) :
    pack outer inner < size * radix := by
  calc
    pack outer inner < outer * radix + radix := Nat.add_lt_add_left inner.isLt _
    _ = (outer + 1) * radix := by rw [Nat.add_mul, Nat.one_mul]
    _ ≤ size * radix := Nat.mul_le_mul_right radix h

def traceLimit (slots choices samples wires : Nat) : Nat :=
  max (2 * (slots * choices) - 1) (2 * (samples * (slots + 1) * wires))

theorem trace_code_lt {slots choices samples wires : Nat} (v : Var slots choices samples wires) :
    v.code < traceLimit slots choices samples wires := by
  cases v with
  | pick slot id =>
    have h := pack_lt id slot.isLt
    have h' : 2 * pack slot.val id < 2 * (slots * choices) - 1 := by omega
    exact Nat.lt_of_lt_of_le h' (Nat.le_max_left ..)
  | value sample stage wire =>
    have h := pack_lt wire (pack_lt stage sample.isLt)
    have h' : 2 * pack (pack sample.val stage) wire + 1 < 2 * (samples * (slots + 1) * wires) := by omega
    exact Nat.lt_of_lt_of_le h' (Nat.le_max_right ..)

inductive SparseVar (slots choices samples wires width : Nat) where
  | trace : Var slots choices samples wires → SparseVar slots choices samples wires width
  | selector : Fin slots → Fin width → SparseVar slots choices samples wires width

def SparseVar.code {slots choices samples wires width : Nat} :
    SparseVar slots choices samples wires width → Nat
  | .trace v => v.code
  | .selector slot bit => traceLimit slots choices samples wires + pack slot.val bit

theorem SparseVar.code_injective {slots choices samples wires width : Nat}
    {a b : SparseVar slots choices samples wires width} (h : a.code = b.code) : a = b := by
  cases a with
  | trace v =>
    cases b with
    | trace w => exact congrArg SparseVar.trace (Var.code_injective h)
    | selector stage bit =>
      have hv := trace_code_lt v
      simp only [SparseVar.code] at h
      omega
  | selector stage bit =>
    cases b with
    | trace v =>
      have hv := trace_code_lt v
      simp only [SparseVar.code] at h
      omega
    | selector other rank =>
      simp only [SparseVar.code] at h
      obtain ⟨hs, hb⟩ := pack_injective (i := stage.val) (j := other.val) (r := bit) (s := rank) (by omega)
      rw [Fin.ext hs, hb]

noncomputable def sparseAssignment {slots choices samples wires width : Nat}
    (value : SparseVar slots choices samples wires width → Bool) (id : Nat) : Bool := by
  classical
  exact if h : ∃ v : SparseVar slots choices samples wires width, v.code = id then value (Classical.choose h) else false

theorem sparseAssignment_code {slots choices samples wires width : Nat}
    (value : SparseVar slots choices samples wires width → Bool) (v : SparseVar slots choices samples wires width) :
    sparseAssignment value v.code = value v := by
  classical
  unfold sparseAssignment
  have h : ∃ x : SparseVar slots choices samples wires width, x.code = v.code := ⟨v, rfl⟩
  rw [dite_eq_left h, SparseVar.code_injective (Classical.choose_spec h)]

end TruthHarness.Sorting.Trace
