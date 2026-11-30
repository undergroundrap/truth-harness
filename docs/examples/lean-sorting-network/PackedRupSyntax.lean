import Lean.Elab.Macro

open Lean TruthHarness.Rup

namespace PackedRupLiteral

def take (bits n : Nat) : Nat × Nat := (n &&& ((1 <<< bits) - 1), n >>> bits)

def nat (v : Nat) : TSyntax `term := ⟨Syntax.mkNumLit (toString v)⟩

def sequence (bits size data : Nat) :
    List Nat × Nat :=
  match size with
  | 0 => ([], data)
  | k + 1 =>
    let (head, remaining) := take bits data
    let (finish, left) := sequence bits k remaining
    (head :: finish, left)

def literal (code : Nat) : MacroM (TSyntax `term) := do
  let id := nat (code >>> 1)
  let sign ← if code % 2 = 1 then `(true) else `(false)
  `(($id, $sign))

def clause (bits data : Nat) : MacroM (TSyntax `term × Nat) := do
  let (length, remaining) := take 12 data
  let (words, remaining) := sequence bits length remaining
  let lits ← words.toArray.mapM literal
  return (← `([$lits,*]), remaining)

def clauses (bits count : Nat) (data : Nat) : MacroM (List (TSyntax `term) × Nat) := do
  match count with
  | 0 => pure ([], data)
  | k + 1 =>
    let (head, n) ← clause bits data
    let (tail, n) ← clauses bits k n
    pure (head :: tail, n)

def referenceLists (bits count : Nat) (data : Nat) : MacroM (List (TSyntax `term) × Nat) := do
  match count with
  | 0 => pure ([], data)
  | k + 1 =>
    let (length, data) := take 12 data
    let (words, data) := sequence bits length data
    let values := words.toArray.map nat
    let next ← `([$values,*])
    let (tail, data) ← referenceLists bits k data
    pure (next :: tail, data)

def tree (bits first height count data : Nat) : MacroM (TSyntax `term × Nat) := do
  if count = 0 then
    return (← `(ClauseTable.empty), data)
  match height with
  | 0 =>
    let (content, data) ← clause bits data
    let key := nat first
    return (← `(ClauseTable.entry $key $content), data)
  | k + 1 =>
    let half := 2 ^ k
    let (left, data) ← tree bits first k (min count half) data
    let (right, data) ← tree bits (first + half) k (count - half) data
    return (← `(ClauseTable.fork $left $right), data)

def unpack (contents : TSyntax `str) : MacroM Nat := do
  let mut result := 0
  for ch in contents.getString.toList do
    let code := ch.toNat
    let digit ←
      if 65 ≤ code && code ≤ 90 then pure (code - 65)
      else if 97 ≤ code && code ≤ 122 then pure (code - 97 + 26)
      else if 48 ≤ code && code ≤ 57 then pure (code - 48 + 52)
      else if ch = '-' then pure 62
      else if ch = '_' then pure 63
      else Macro.throwErrorAt contents "Invalid compact proof literal"
    result := (result <<< 6) ||| digit
  return result

syntax "rupFormula%" num num str : term
macro_rules
  | `(rupFormula% $bits:num $count:num $data:str) => do
    if count.getNat > 512 then Macro.throwErrorAt count "Expected a bounded formula literal"
    let (values, remaining) ← clauses bits.getNat count.getNat (← unpack data)
    if remaining != 0 then Macro.throwErrorAt data "Unexpected tail in formula literal"
    let encoded := values.toArray
    `([$encoded,*])

syntax "rupHints%" num num str : term
macro_rules
  | `(rupHints% $bits:num $count:num $data:str) => do
    if count.getNat > 32 then Macro.throwErrorAt count "Expected a bounded hint literal"
    let (values, remaining) ← referenceLists bits.getNat count.getNat (← unpack data)
    if remaining != 0 then Macro.throwErrorAt data "Unexpected tail in hint literal"
    let encoded := values.toArray
    `([$encoded,*])

syntax "rupTable%" num num num num str : term
macro_rules
  | `(rupTable% $bits:num $first:num $height:num $count:num $data:str) => do
    if height.getNat > 8 || count.getNat > 256 then Macro.throwErrorAt count "Expected a bounded clause table literal"
    let (result, remaining) ← tree bits.getNat first.getNat height.getNat count.getNat (← unpack data)
    if remaining != 0 then Macro.throwErrorAt data "Unexpected tail in table literal"
    pure result

end PackedRupLiteral

example : (rupFormula% 2 1 "BAB" : Formula) = [[(0, true)]] := rfl
