import Std

theorem three_binary_pair_compatibility (xy xz yz : Bool) :
    (∃ a b c : Bool, (a != b) = xy ∧ (a != c) = xz ∧ (b != c) = yz) ↔
      (xy != xz) = yz := by
  constructor
  · rintro ⟨a, b, c, ab, ac, bc⟩
    rw [← ab, ← ac, ← bc]
    cases a <;> cases b <;> cases c <;> decide
  · intro compatible
    exact ⟨false, xy, xz, by cases xy <;> decide, by cases xz <;> decide, compatible⟩
