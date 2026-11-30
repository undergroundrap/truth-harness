import Init.Data.BitVec.Lemmas
import Std.Tactic

namespace HumSign

def sourceTag (word : BitVec 64) : Nat :=
  if word.toInt < 0 then 0 else if word.toInt = 0 then 1 else 2

def candidateTag (word : BitVec 64) : Nat :=
  (if 0 ≤ word.toInt then 1 else 0) + (if 0 < word.toInt then 1 else 0)

def unsignedTag (word : BitVec 64) : Nat :=
  if word.toNat < 0 then 0 else if word.toNat = 0 then 1 else 2

def observed (tag : Nat) : Nat × String :=
  (tag, if tag = 0 then "negative" else if tag = 1 then "zero" else "positive")

def minusOne : BitVec 64 := BitVec.ofInt 64 (-1)

theorem controls :
    (∀ word : BitVec 64, observed (sourceTag word) = observed (candidateTag word)) ∧
    observed (sourceTag minusOne) = (0, "negative") ∧
    observed (unsignedTag minusOne) = (2, "positive") := by
  refine ⟨?_, ?_, ?_⟩
  · intro word
    apply congrArg observed
    unfold sourceTag candidateTag
    by_cases negative : word.toInt < 0
    · have notNonnegative : ¬ 0 ≤ word.toInt := by omega
      have notPositive : ¬ 0 < word.toInt := by omega
      simp [negative, notNonnegative, notPositive]
    · have nonnegative : 0 ≤ word.toInt := by omega
      by_cases isZero : word.toInt = 0
      · simp [negative, nonnegative, isZero]
      · have positive : 0 < word.toInt := by omega
        simp [negative, nonnegative, isZero, positive]
  · decide +kernel
  · decide +kernel

end HumSign
