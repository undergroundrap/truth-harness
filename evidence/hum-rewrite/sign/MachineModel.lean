import Init.Data.BitVec.Lemmas

namespace HumSignMachine

inductive Op where
  | pushFrame | enterFrame | testWord | jumpLess | jumpBelow | jumpEqual
  | jump | setWord | zeroWord | storeWord | clearStatus | leaveFrame | popFrame | ret

-- Accept only the observed unprefixed/properly REX-prefixed forms. The model
-- supports the unsigned conditional mutation as well as the original jumps.
def atPc (raw : List Nat) (pc : Nat) : Option (Op × Nat × Nat) :=
  match raw.drop pc with
  | 0x55 :: _ => some (.pushFrame, pc + 1, 0)
  | 0x48 :: 0x89 :: 0xe5 :: _ => some (.enterFrame, pc + 3, 0)
  | 0x48 :: 0x85 :: 0xff :: _ => some (.testWord, pc + 3, 0)
  | 0x0f :: 0x8c :: rel :: 0 :: 0 :: 0 :: _ => some (.jumpLess, pc + 6, rel)
  | 0x0f :: 0x82 :: rel :: 0 :: 0 :: 0 :: _ => some (.jumpBelow, pc + 6, rel)
  | 0x0f :: 0x84 :: rel :: 0 :: 0 :: 0 :: _ => some (.jumpEqual, pc + 6, rel)
  | 0xe9 :: rel :: 0 :: 0 :: 0 :: _ => some (.jump, pc + 5, rel)
  | 0xbf :: value :: 0 :: 0 :: 0 :: _ => some (.setWord, pc + 5, value)
  | 0x48 :: 0x33 :: 0xff :: _ => some (.zeroWord, pc + 3, 0)
  | 0x48 :: 0x89 :: 0x3a :: _ => some (.storeWord, pc + 3, 0)
  | 0x33 :: 0xc0 :: _ => some (.clearStatus, pc + 2, 0)
  | 0x48 :: 0x89 :: 0xec :: _ => some (.leaveFrame, pc + 3, 0)
  | 0x5d :: _ => some (.popFrame, pc + 1, 0)
  | [0xc3] => some (.ret, pc + 1, 0)
  | _ => none

structure Flags where
  sign : Bool := false
  zero : Bool := false
  carry : Bool := false

structure State where
  pc : Nat
  tagRegister : Option Nat := none
  flags : Option Flags := none
  statusCleared : Bool := false
  frame : Nat := 0
  tag : Option Nat := none
  stores : Nat := 0

-- The frame states describe the push, frame setup, teardown and pop on a
-- valid caller stack. The only data store is to the separate valid RDX slot.
-- A test reads the input register before it is overwritten by a tag.
def run (raw : List Nat) (input : Flags) : Nat → State → Option (Nat × Nat × Nat)
  | 0, _ => none
  | fuel + 1, state => do
    let (op, next, operand) ← atPc raw state.pc
    let step := run raw input fuel
    let state' := { state with pc := next }
    match op with
    | .pushFrame => if state.frame = 0 then step { state' with frame := 1 } else none
    | .enterFrame => if state.frame = 1 then step { state' with frame := 2 } else none
    | .testWord => if state.tagRegister.isNone then step { state' with flags := some input } else none
    | .jumpLess => do
      let flags ← state.flags
      step { state' with pc := if flags.sign then next + operand else next }
    | .jumpBelow => do
      let flags ← state.flags
      step { state' with pc := if flags.carry then next + operand else next }
    | .jumpEqual => do
      let flags ← state.flags
      step { state' with pc := if flags.zero then next + operand else next }
    | .jump => step { state' with pc := next + operand }
    | .setWord => step { state' with tagRegister := some operand }
    | .zeroWord => step { state' with tagRegister := some 0, flags := some { zero := true } }
    | .storeWord => do
      let tag ← state.tagRegister
      step { state' with tag := some tag, stores := state.stores + 1 }
    | .clearStatus => step { state' with statusCleared := true, flags := some { zero := true } }
    | .leaveFrame => if state.frame = 2 then step { state' with frame := 3 } else none
    | .popFrame => if state.frame = 3 then step { state' with frame := 0 } else none
    | .ret => if state.frame = 0 ∧ state.statusCleared then state.tag.map (fun tag => (tag, 0, state.stores)) else none

def executeFlags (raw : List Nat) (negative zero : Bool) : Option (Nat × Nat × Nat) :=
  run raw { sign := negative, zero } 18 { pc := 0 }

def execute (raw : List Nat) (word : BitVec 64) : Option (Nat × Nat × Nat) :=
  executeFlags raw word.msb (decide (word = 0))

def sourceTag (word : BitVec 64) : Nat :=
  if word.toInt < 0 then 0 else if word.toInt = 0 then 1 else 2

end HumSignMachine
