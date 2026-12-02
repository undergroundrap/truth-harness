import Finite
import ReadLayer

namespace ChoiceOneByte
open WeightedClosure

structure State where
  eax : Nat
  edx : Nat
  esi : Nat
  edi : Nat
  r8d : Nat
  deriving DecidableEq

inductive Op where | xchgEdx | xchgEsi | xchgEdi
  deriving DecidableEq

def actions : List Op := [.xchgEdx, .xchgEsi, .xchgEdi]

def encoding : Op → List Nat
  | .xchgEdx => [0x92]
  | .xchgEsi => [0x96]
  | .xchgEdi => [0x97]

def cost (op : Op) : Nat := (encoding op).length

def swap (s : State) : Op → State
  | .xchgEdx => { s with eax := s.edx, edx := s.eax }
  | .xchgEsi => { s with eax := s.esi, esi := s.eax }
  | .xchgEdi => { s with eax := s.edi, edi := s.eax }

def next (s : State) (op : Op) : Option State := some (swap s op)
def edge (s : State) (op : Op) (t : State) : Prop := next s op = some t

def maskFor (reg : Nat) : Nat :=
  (List.range 32).foldl (fun mask assignment =>
    if assignment.testBit reg then mask ||| (2 ^ assignment) else mask) 0

def start : State := ⟨maskFor 0, maskFor 1, maskFor 2, maskFor 3, maskFor 4⟩

def wantedEdi : Nat :=
  (start.edx &&& start.esi) ||| ((0xffffffff ^^^ start.edx) &&& start.eax)

def goal (s : State) : Bool :=
  decide (s.eax = start.eax ∧ s.edx = start.edx ∧ s.esi = start.esi ∧ s.edi = wantedEdi)

def wordsLE : List Nat → Option (List Nat)
  | [] => some []
  | b0 :: b1 :: b2 :: b3 :: tail =>
    (wordsLE tail).map ((b0 + 256 * (b1 + 256 * (b2 + 256 * b3))) :: ·)
  | _ => none

def statesByFive : List Nat → Option (List State)
  | [] => some []
  | a :: d :: s :: i :: r :: tail => (statesByFive tail).map (⟨a, d, s, i, r⟩ :: ·)
  | _ => none

def decodeLayer (bytes : List Nat) : Option (List State) :=
  (wordsLE bytes).bind statesByFive

def rawZero : List Nat := layer_bytes% "/repo/docs/examples/lean-weighted-closure/evidence/choice/layer-0.bin" 0 20
def rawOne : List Nat := layer_bytes% "/repo/docs/examples/lean-weighted-closure/evidence/choice/layer-1.bin" 0 60

def rows : List (State × Nat) :=
  ((decodeLayer rawZero).getD []).map (·, 0) ++ ((decodeLayer rawOne).getD []).map (·, 1)

theorem allActions (op : Op) : op ∈ actions := by cases op <;> decide

theorem encodingCheck : actions.map encoding = [[0x92], [0x96], [0x97]] := by decide +kernel

theorem targetTruthTable : (List.range 32).all (fun i =>
    wantedEdi.testBit i == ((start.edx.testBit i && start.esi.testBit i) ||
      (!start.edx.testBit i && start.eax.testBit i))) = true := by decide +kernel

theorem seedBytes : decodeLayer rawZero = some [start] := by decide +kernel

theorem successorBytes : decodeLayer rawOne = some (actions.map (swap start)) := by decide +kernel

theorem covered : checkCoverage next cost actions 1 rows = true := by decide +kernel
theorem nonaccepting : checkSafe goal rows = true := by decide +kernel

theorem excludesWithinOneByte (run : Walk edge start moves last)
    (affordable : total cost moves ≤ 1) : ¬ goal last = true :=
  excludes (coverage_sound allActions covered) (safe_sound nonaccepting)
    (by decide +kernel) run affordable

#print axioms ChoiceOneByte.encodingCheck
#print axioms ChoiceOneByte.targetTruthTable
#print axioms ChoiceOneByte.seedBytes
#print axioms ChoiceOneByte.successorBytes
#print axioms ChoiceOneByte.covered
#print axioms ChoiceOneByte.nonaccepting
#print axioms ChoiceOneByte.excludesWithinOneByte

end ChoiceOneByte
