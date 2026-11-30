import Init

namespace HumMajorityBitModel

inductive Bit where
  | zero | one | undef | poison
  deriving BEq, DecidableEq

inductive Op where
  | bitAnd | bitOr | bitXor

def permits (value : Bit) (bit : Bool) : Bool :=
  match value with
  | .zero => !bit
  | .one => bit
  | .undef => true
  | .poison => false

def eval (op : Op) (a b : Bool) : Bool :=
  match op with
  | .bitAnd => a && b
  | .bitOr => a || b
  | .bitXor => a ^^ b

def applyBit (op : Op) (a b : Bit) : Bit :=
  if a == .poison || b == .poison then .poison else
    let canBe := fun bit => [false, true].any fun first =>
      [false, true].any fun second => permits a first && permits b second && eval op first second == bit
    if canBe false then
      if canBe true then .undef else .zero
    else .one

-- Concrete choices in the replacement must also be available in the source.
-- The strict operations in this fragment transmit poison.
def refines (source replacement : Bit) : Bool :=
  source == .poison ||
    (replacement != .poison && [false, true].all fun bit =>
      !permits replacement bit || permits source bit)

end HumMajorityBitModel
