import Std

def rwTaggedSignature (span base signature : Int) : Int :=
  base + (2 * span + 1) * signature

def rwDecodePriceSignature (span encoded : Int) : Int × Int :=
  let signature := (encoded + span) / (2 * span + 1)
  (signature, encoded - (2 * span + 1) * signature)

theorem rw_decode_price_signature (span base signature : Int) (lower : -span ≤ base) (upper : base ≤ span) :
    rwDecodePriceSignature span (rwTaggedSignature span base signature) = (signature, base) := by
  have stridePositive : 0 < 2 * span + 1 := by omega
  have within : (base + span) / (2 * span + 1) = 0 :=
    Int.ediv_eq_zero_of_lt (by omega) (by omega)
  have divide : (base + (2 * span + 1) * signature + span) / (2 * span + 1) = signature := by
    rw [show base + (2 * span + 1) * signature + span = base + span + signature * (2 * span + 1) by
      rw [Int.mul_comm (2 * span + 1) signature]; omega]
    rw [Int.add_mul_ediv_right (base + span) signature (by omega), within]
    simp
  simp [rwTaggedSignature, rwDecodePriceSignature, divide]
