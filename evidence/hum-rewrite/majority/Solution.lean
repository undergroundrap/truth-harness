import Init.Data.BitVec.Lemmas

namespace HumMajority

def original (a b c : BitVec 32) : BitVec 32 :=
  ((a &&& b) ^^^ (a &&& c)) ^^^ (b &&& c)

def factored (a b c : BitVec 32) : BitVec 32 :=
  (a &&& b) ||| ((a ||| b) &&& c)

def incorrect (a b c : BitVec 32) : BitVec 32 :=
  (a &&& b) ^^^ ((a ||| b) &&& c)

private theorem bitMajority (a b c : Bool) :
    (((a && b) ^^ (a && c)) ^^ (b && c)) = ((a && b) || ((a || b) && c)) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem rewriteAndControl :
    (∀ a b c : BitVec 32, original a b c = factored a b c) ∧
    original 1 1 1 = 1 ∧ incorrect 1 1 1 = 0 := by
  refine ⟨?_, ?_, ?_⟩
  · intro a b c
    apply BitVec.eq_of_getLsbD_eq_iff.mpr
    intro bit _
    simp only [original, factored, BitVec.getLsbD_and, BitVec.getLsbD_xor, BitVec.getLsbD_or]
    exact bitMajority (a.getLsbD bit) (b.getLsbD bit) (c.getLsbD bit)
  · decide +kernel
  · decide +kernel

end HumMajority
