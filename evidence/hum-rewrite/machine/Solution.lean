import Init.Data.BitVec.Lemmas

namespace HumMajorityMachine

abbrev Word := BitVec 32

inductive Register where
  | eax | edx | esi | edi
  deriving DecidableEq

inductive Op where
  | mov | bitAnd | bitOr | bitXor

structure Instruction where
  op : Op
  dest : Register
  src : Register

def registerOf : Nat → Option Register
  | 0 => some .eax
  | 2 => some .edx
  | 6 => some .esi
  | 7 => some .edi
  | _ => none

def opOf : Nat → Option Op
  | 0x89 => some .mov
  | 0x21 => some .bitAnd
  | 0x09 => some .bitOr
  | 0x31 => some .bitXor
  | _ => none

-- The only accepted terminator is a single near RET. The data instructions are
-- the unprefixed register-register r/m32, r32 encodings with ModRM.mod = 3.
def decode : List Nat → Option (List Instruction)
  | [0xc3] => some []
  | opcode :: modrm :: rest => do
    if modrm < 192 ∨ 256 ≤ modrm then none else
      let op ← opOf opcode
      let dest ← registerOf (modrm % 8)
      let src ← registerOf (modrm / 8 % 8)
      let tail ← decode rest
      some (⟨op, dest, src⟩ :: tail)
  | _ => none

def value (op : Op) (dest src : Word) : Word :=
  match op with
  | .mov => src
  | .bitAnd => dest &&& src
  | .bitOr => dest ||| src
  | .bitXor => dest ^^^ src

def step (regs : Register → Word) (instruction : Instruction) : Register → Word :=
  fun reg => if reg = instruction.dest then value instruction.op (regs reg) (regs instruction.src)
    else regs reg

def sysV (a b c spare : Word) : Register → Word
  | .eax => spare
  | .edx => c
  | .esi => b
  | .edi => a

def run (bytes : List Nat) (a b c spare : Word) : Option Word := do
  let program ← decode bytes
  some ((program.foldl step (sysV a b c spare)) .eax)

def original (a b c : Word) : Word :=
  ((a &&& b) ^^^ (a &&& c)) ^^^ (b &&& c)

def baselineBytes : List Nat := [0x89, 0xd0, 0x31, 0xf0, 0x21, 0xf8, 0x21, 0xf2, 0x31, 0xd0, 0xc3]
def candidateBytes : List Nat := [0x89, 0xf0, 0x21, 0xf8, 0x09, 0xfe, 0x21, 0xd6, 0x09, 0xf0, 0xc3]
def changedBytes : List Nat := [0x89, 0xf0, 0x21, 0xf8, 0x09, 0xfe, 0x21, 0xd6, 0x31, 0xf0, 0xc3]

private theorem baselineWord (a b c : Word) :
    (((c ^^^ b) &&& a) ^^^ (c &&& b)) = original a b c := by
  apply BitVec.eq_of_getLsbD_eq_iff.mpr
  intro i _
  simp only [original, BitVec.getLsbD_and, BitVec.getLsbD_xor]
  cases a.getLsbD i <;> cases b.getLsbD i <;> cases c.getLsbD i <;> rfl

private theorem candidateWord (a b c : Word) :
    ((b &&& a) ||| ((b ||| a) &&& c)) = original a b c := by
  apply BitVec.eq_of_getLsbD_eq_iff.mpr
  intro i _
  simp only [original, BitVec.getLsbD_and, BitVec.getLsbD_or, BitVec.getLsbD_xor]
  cases a.getLsbD i <;> cases b.getLsbD i <;> cases c.getLsbD i <;> rfl

theorem emittedBodies :
    (∀ a b c spare : Word, run baselineBytes a b c spare = some (original a b c)) ∧
    (∀ a b c spare : Word, run candidateBytes a b c spare = some (original a b c)) ∧
    original 1 1 1 = 1 ∧ run changedBytes 1 1 1 0 = some 0 ∧
    (decode [0x89, 0x30, 0xc3]).isNone = true := by
  refine ⟨?_, ?_, ?_, ?_, ?_⟩
  · intro a b c spare
    exact congrArg some (baselineWord a b c)
  · intro a b c spare
    exact congrArg some (candidateWord a b c)
  · decide +kernel
  · decide +kernel
  · decide +kernel

end HumMajorityMachine
