import Std

def rwOptionalArcFee (base fee : Int) (used : Bool) : Int :=
  if used then base + fee else base

def rwDecodeMarkedPrice (span encoded fee : Int) : Bool × Int :=
  if span < encoded then (true, encoded - (2 * span + 1) + fee) else (false, encoded)

theorem rw_marked_price_replay (span base fee : Int) (lower : -span ≤ base) (upper : base ≤ span) (used : Bool) :
    rwDecodeMarkedPrice span (rwOptionalArcFee base (2 * span + 1) used) fee =
      (used, rwOptionalArcFee base fee used) := by
  cases used with
  | false =>
    have ordinary : ¬ span < base := by omega
    simp [rwOptionalArcFee, rwDecodeMarkedPrice, ordinary]
  | true =>
    have tagged : span < base + (2 * span + 1) := by omega
    simp [rwOptionalArcFee, rwDecodeMarkedPrice, tagged]
