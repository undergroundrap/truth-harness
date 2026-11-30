namespace TruthHarness.Dimacs

open TruthHarness.Rup

def acceptedByte (byte : Nat) : Bool :=
  decide (byte = 9 ∨ byte = 10 ∨ byte = 13 ∨ (32 ≤ byte ∧ byte ≤ 126))

def splitAt (separates : Nat → Bool) : List Nat → List (List Nat)
  | [] => [[]]
  | byte :: rest =>
    let pieces := splitAt separates rest
    if separates byte then [] :: pieces
    else match pieces with
      | [] => [[byte]]
      | first :: tail => (byte :: first) :: tail

def trimSpace (byte : Nat) : Bool := byte == 9 || byte == 13 || byte == 32

def tokens (line : List Nat) : List (List Nat) :=
  let trimmed := ((line.dropWhile trimSpace).reverse.dropWhile trimSpace).reverse
  (splitAt (fun byte => byte == 9 || byte == 32) trimmed).filter fun token => !token.isEmpty

def isData : List (List Nat) → Bool
  | [] | [99] :: _ => false
  | _ => true

def dataLines (bytes : List Nat) : List (List (List Nat)) :=
  ((splitAt (· == 10) bytes).map tokens).filter isData

def decimalStep (value : Nat) (digit : Nat) : Option Nat :=
  if 48 ≤ digit ∧ digit ≤ 57 then some (value * 10 + (digit - 48)) else none

def unsigned : List Nat → Option Nat
  | [48] => some 0
  | first :: rest =>
    if 49 ≤ first ∧ first ≤ 57 then rest.foldlM decimalStep (first - 48) else none
  | [] => none

def magnitude (variables : Nat) (digits : List Nat) (positive : Bool) : Option Lit := do
  let value ← unsigned digits
  if 0 < value ∧ value ≤ variables then some (value - 1, positive) else none

def literal (variables : Nat) : List Nat → Option Lit
  | 45 :: rest => magnitude variables rest false
  | digits => magnitude variables digits true

def clause (variables : Nat) (words : List (List Nat)) : Option Clause :=
  match words.reverse with
  | [48] :: rest => rest.reverse.mapM (literal variables)
  | _ => none

def dimensions : List (List Nat) → Option (Nat × Nat)
  | [[112], [99, 110, 102], n, m] => do
    let variables ← unsigned n
    let rows ← unsigned m
    if variables ≤ 10000000 ∧ rows ≤ 10000000 then some (variables, rows) else none
  | _ => none

def parseHeader (bytes : List Nat) : Option (Nat × Nat) :=
  if bytes.all acceptedByte then
    match dataLines bytes with
    | [line] => dimensions line
    | _ => none
  else none

def parseRows (variables : Nat) (bytes : List Nat) : Option Formula :=
  if bytes.all acceptedByte then (dataLines bytes).mapM (clause variables) else none

def parseFile (bytes : List Nat) : Option (Nat × Formula) := do
  if bytes.length > 4 * 1024 * 1024 || !(bytes.all acceptedByte) then none else
    match dataLines bytes with
    | [] => none
    | header :: body =>
      let (variables, declared) ← dimensions header
      if body.length ≠ declared then none else
        let result ← body.mapM (clause variables)
        some (variables, result)

end TruthHarness.Dimacs
