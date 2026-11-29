import Std

def UnitStep (step : Int) : Prop := 0 ≤ step ∧ step ≤ 1

theorem preserves_adjacent_lift (left right dl dr : Int)
    (before : left < right) (moveLeft : UnitStep dl) (moveRight : UnitStep dr)
    (distinct : left + dl ≠ right + dr) : left + dl < right + dr := by
  unfold UnitStep at moveLeft moveRight
  omega
