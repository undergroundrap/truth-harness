namespace TruthHarness.K21

open TruthHarness.Dimacs

abbrev Row := List Int × Nat

def signed : List Nat → Option Int
  | 45 :: digits => do
    let value ← unsigned digits
    if value = 0 then none else some (-Int.ofNat value)
  | digits => (unsigned digits).map Int.ofNat

def dimensions : List (List Nat) → Option (Nat × Nat)
  | [[75, 50, 49], [52, 50], [49, 50], denominator, rows] => do
    let den ← unsigned denominator
    let count ← unsigned rows
    if 0 < den ∧ count ≤ 100000 then some (den, count) else none
  | _ => none

def pointRow (palette : Nat) (words : List (List Nat)) : Option Row := do
  let color :: reversed := words.reverse | none
  let label ← unsigned color
  if label ≥ palette ∨ reversed.length ≠ 12 then none else
    let point ← reversed.reverse.mapM signed
    some (point, label)

def parseHeader (bytes : List Nat) : Option (Nat × Nat) :=
  if bytes.all acceptedByte then
    match dataLines bytes with
    | [tokens] => dimensions tokens
    | _ => none
  else none

def parseRows (palette : Nat) (bytes : List Nat) : Option (List Row) :=
  if bytes.all acceptedByte then (dataLines bytes).mapM (pointRow palette) else none

def parseFile (palette : Nat) (bytes : List Nat) : Option (Nat × List Row) := do
  if bytes.length > 4 * 1024 * 1024 || !(bytes.all acceptedByte) then none else
    let header :: body := dataLines bytes | none
    let (den, expected) ← dimensions header
    let rows ← body.mapM (pointRow palette)
    if rows.length ≠ expected then none else some (den, rows)

inductive Segments (palette : Nat) : List (List Nat) → List (List Row) → Prop where
  | nil : Segments palette [] []
  | cons {bytes rows rest parsed} : parseRows palette bytes = some rows →
      Segments palette rest parsed → Segments palette (bytes :: rest) (rows :: parsed)

private theorem read_header {bytes : List Nat} {den rows : Nat}
    (checked : parseHeader bytes = some (den, rows)) : bytes.all acceptedByte = true ∧
    ∃ tokens, dataLines bytes = [tokens] ∧ dimensions tokens = some (den, rows) := by
  unfold parseHeader at checked
  split at checked
  next ascii =>
    refine ⟨ascii, ?_⟩
    cases body : dataLines bytes with
    | nil => simp [body] at checked
    | cons line following =>
      cases following with
      | nil => exact ⟨line, rfl, by simpa [body] using checked⟩
      | cons next rest => simp [body] at checked
  next => contradiction

private theorem read_segments {palette : Nat} {parts : List (List Nat)} {rows : List (List Row)}
    (checked : Segments palette parts rows) : (joinSegments parts).all acceptedByte = true ∧
    (dataLines (joinSegments parts)).mapM (pointRow palette) = some rows.flatten := by
  induction checked with
  | nil => exact ⟨rfl, rfl⟩
  | cons first rest ih =>
    unfold parseRows at first
    split at first
    next ascii =>
      obtain ⟨restAscii, decoded⟩ := ih
      constructor
      · simp [joinSegments, List.all_append, ascii, restAscii, acceptedByte]
      · simp [joinSegments, dataLines_append_newline, List.mapM_append, first, decoded]
    next => contradiction

theorem parseFile_joined {palette den count : Nat} {header : List Nat}
    {parts : List (List Nat)} {rows : List (List Row)}
    (headerRead : parseHeader header = some (den, count))
    (partsRead : Segments palette parts rows) (rowCount : rows.flatten.length = count)
    (byteLimit : (joinSegments (header :: parts)).length ≤ 4 * 1024 * 1024) :
    parseFile palette (joinSegments (header :: parts)) = some (den, rows.flatten) := by
  obtain ⟨headerAscii, tokens, headerTokens, parsedDimensions⟩ := read_header headerRead
  obtain ⟨bodyAscii, decoded⟩ := read_segments partsRead
  have ascii : (joinSegments (header :: parts)).all acceptedByte = true := by
    simp [joinSegments, List.all_append, headerAscii, bodyAscii, acceptedByte]
  have lines : dataLines (joinSegments (header :: parts)) = tokens :: dataLines (joinSegments parts) := by
    simp [joinSegments, dataLines_append_newline, headerTokens]
  have within : ¬ (joinSegments (header :: parts)).length > 4 * 1024 * 1024 := Nat.not_lt_of_ge byteLimit
  simp [parseFile, within, ascii, lines, parsedDimensions, decoded, rowCount]

end TruthHarness.K21
