import Init.Data.BitVec.Lemmas

namespace HumMajority

def original (a b c : BitVec 32) : BitVec 32 :=
  ((a &&& b) ^^^ (a &&& c)) ^^^ (b &&& c)

def factored (a b c : BitVec 32) : BitVec 32 :=
  (a &&& b) ||| ((a ||| b) &&& c)

def incorrect (a b c : BitVec 32) : BitVec 32 :=
  (a &&& b) ^^^ ((a ||| b) &&& c)

theorem rewriteAndControl :
    (∀ a b c : BitVec 32, original a b c = factored a b c) ∧
    original 1 1 1 = 1 ∧ incorrect 1 1 1 = 0 := by
  sorry

end HumMajority
