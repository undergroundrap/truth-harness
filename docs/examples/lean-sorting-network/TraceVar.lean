namespace TruthHarness.Sorting.Trace

def pack {radix : Nat} (outer : Nat) (inner : Fin radix) : Nat :=
  outer * radix + inner.val

theorem pack_injective {radix : Nat} {i j : Nat} {r s : Fin radix}
    (h : pack i r = pack j s) : i = j ∧ r = s := by
  have hm := congrArg (fun v => v % radix) h
  have hr : r = s := Fin.ext (by
    simpa [pack, Nat.add_mod, Nat.mul_mod, Nat.mod_mod, Nat.mod_eq_of_lt r.isLt,
      Nat.mod_eq_of_lt s.isLt] using hm)
  subst s
  have hp : 0 < radix := Nat.lt_of_le_of_lt (Nat.zero_le _) r.isLt
  have hsum : i * radix + r.val = j * radix + r.val := h
  have hmul := Nat.add_right_cancel hsum
  exact ⟨Nat.mul_right_cancel hp hmul, rfl⟩

inductive Var (slots choices samples wires : Nat) where
  | pick : Fin slots → Fin choices → Var slots choices samples wires
  | value : Fin samples → Fin (slots + 1) → Fin wires → Var slots choices samples wires

def Var.code {slots choices samples wires : Nat} : Var slots choices samples wires → Nat
  | .pick slot choice => 2 * pack slot.val choice
  | .value sample stage wire => 2 * pack (pack sample.val stage) wire + 1

theorem Var.code_injective {slots choices samples wires : Nat}
    {a b : Var slots choices samples wires} (h : a.code = b.code) : a = b := by
  cases a <;> cases b
  · simp only [Var.code] at h
    rename_i i r j s
    obtain ⟨hij, hrs⟩ := pack_injective (i := i.val) (j := j.val) (r := r) (s := s) (by omega)
    rw [Fin.ext hij, hrs]
  · simp only [Var.code] at h
    omega
  · simp only [Var.code] at h
    omega
  · rename_i a sa aw b sb bw
    simp only [Var.code] at h
    obtain ⟨hs, hw⟩ := pack_injective (i := pack a.val sa) (j := pack b.val sb)
      (r := aw) (s := bw) (by omega)
    obtain ⟨hab, hstage⟩ := pack_injective hs
    rw [Fin.ext hab, hstage, hw]

noncomputable def assignment {slots choices samples wires : Nat}
    (value : Var slots choices samples wires → Bool) (id : Nat) : Bool := by
  classical
  exact if h : ∃ v : Var slots choices samples wires, v.code = id then value (Classical.choose h) else false

theorem assignment_code {slots choices samples wires : Nat}
    (value : Var slots choices samples wires → Bool) (v : Var slots choices samples wires) :
    assignment value v.code = value v := by
  classical
  unfold assignment
  have h : ∃ x : Var slots choices samples wires, x.code = v.code := ⟨v, rfl⟩
  rw [dite_eq_left h, Var.code_injective (Classical.choose_spec h)]

end TruthHarness.Sorting.Trace
