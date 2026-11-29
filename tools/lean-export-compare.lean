import Lake.Check.Compare
import Lake.Check.Axioms

open Lean

def allowedAxioms : Array Name := #[`propext, `Quot.sound, `Classical.choice]

-- Lean 4.36.0 Lake.Check.primitiveTargets. Its matching rule checks these
-- definitions against the trusted environment before kernel replay.
def primitives : Array Name := #[
  `Nat.add, `Nat.sub, `Nat.mul, `Nat.pow, `Nat.gcd, `Nat.div, `Nat.mod,
  `Nat.beq, `Nat.ble, `Nat.land, `Nat.lor, `Nat.xor, `Nat.shiftLeft, `Nat.shiftRight,
  `String.ofList, `Char.ofNat, `List, `eagerReduce, `Nat, `String, `String.mk, `Char,
  `optParam, `autoParam, `semiOutParam, `outParam
]

def main : List String → IO Unit
  | ["roots", name] => do
    let roots := #[`Quot, `Quot.mk, `Quot.lift, `Quot.ind, name.toName] ++ allowedAxioms ++ primitives
    for root in roots do
      IO.println root
  | ["compare", name] => do
    let challenge ← LeanExport.parseStream <| .ofHandle (← IO.FS.Handle.mk "/inputs/challenge.ndjson" .read)
    let solution ← LeanExport.parseStream <| .ofHandle (← IO.FS.Handle.mk "/inputs/solution.ndjson" .read)
    let theorems := #[name.toName]
    IO.ofExcept <| Lake.Check.compareAt challenge solution (theorems ++ allowedAxioms) #[] primitives
    IO.ofExcept <| Lake.Check.checkAxioms solution theorems #[] allowedAxioms
  | _ => throw <| IO.userError "expected roots or compare and a theorem name"
