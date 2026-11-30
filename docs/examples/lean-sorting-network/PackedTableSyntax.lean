import Lean.Elab.Macro

open Lean
open TruthHarness.Sorting.SubsetReachability

namespace PackedSortingTable

def field (width value : Nat) : Nat × Nat :=
  (value &&& ((1 <<< width) - 1), value >>> width)

def fields (width : Nat) : Nat → Nat → List Nat × Nat
  | 0, value => ([], value)
  | count + 1, value =>
    let (head, remaining) := field width value
    let (tail, finish) := fields width count remaining
    (head :: tail, finish)

def number (n : Nat) : TSyntax `term := ⟨Syntax.mkNumLit (toString n)⟩

def row (bits indexBits raw : Nat) : MacroM (TSyntax `term × Nat) := do
  let (width, rest) := field 5 raw
  let (refs, rest) := field 7 rest
  let (state, rest) := fields bits width rest
  let (links, rest) := fields indexBits refs rest
  let words := state.toArray.map number
  let targets := links.toArray.map number
  let nodeTerm ← `(Row.mk [$words,*] [$targets,*])
  pure (nodeTerm, rest)

partial def tree (bits indexBits start count raw : Nat) : MacroM (TSyntax `term × Nat) := do
  if count = 0 then
    return (← `(Table.empty), raw)
  let middle := count / 2
  let id := number (start + middle)
  let (root, remaining) ← row bits indexBits raw
  let (left, remaining) ← tree bits indexBits start middle remaining
  let (right, remaining) ← tree bits indexBits (start + middle + 1) (count - middle - 1) remaining
  return (← `(Table.node $id $root $left $right), remaining)

syntax "packedRow%" num num num : term
macro_rules
  | `(packedRow% $bits:num $indexBits:num $payload:num) => do
    let (result, leftover) ← row bits.getNat indexBits.getNat payload.getNat
    if leftover != 0 then Macro.throwErrorAt payload "Unexpected bits after packed sorting row"
    pure result

syntax "packedTable%" num num num num num : term
macro_rules
  | `(packedTable% $bits:num $indexBits:num $start:num $count:num $payload:num) => do
    if count.getNat > 63 then Macro.throwErrorAt count "Expected at most 63 rows per table literal"
    let (result, leftover) ← tree bits.getNat indexBits.getNat start.getNat count.getNat payload.getNat
    if leftover != 0 then Macro.throwErrorAt payload "Unexpected bits after packed sorting table"
    pure result

end PackedSortingTable

example : (packedTable% 14 1 5 1 0x1021).atKey 5 = some [1] := rfl
