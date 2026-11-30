namespace TruthHarness.Dimacs

open TruthHarness.Rup

private theorem splitAt_nonempty (separates : Nat → Bool) (bytes : List Nat) :
    splitAt separates bytes ≠ [] := by
  cases bytes with
  | nil => simp [splitAt]
  | cons byte rest =>
    simp only [splitAt]
    split
    · simp
    · cases splitAt separates rest <;> simp

private theorem splitAt_append_delimiter (separates : Nat → Bool) (delimiter : Nat)
    (atDelimiter : separates delimiter = true) (left right : List Nat) :
    splitAt separates (left ++ delimiter :: right) =
      splitAt separates left ++ splitAt separates right := by
  induction left with
  | nil => simp [splitAt, atDelimiter]
  | cons byte rest ih =>
    simp only [List.cons_append, splitAt]
    rw [ih]
    by_cases atByte : separates byte = true
    · simp [atByte]
    · cases h : splitAt separates rest with
      | nil => exact False.elim (splitAt_nonempty separates rest h)
      | cons first tail => simp [atByte]

theorem dataLines_append_newline (left right : List Nat) :
    dataLines (left ++ 10 :: right) = dataLines left ++ dataLines right := by
  unfold dataLines
  rw [splitAt_append_delimiter _ 10 (by decide)]
  simp [List.map_append, List.filter_append]

def joinSegments : List (List Nat) → List Nat
  | [] => []
  | raw :: rest => raw ++ 10 :: joinSegments rest

theorem joinSegments_length (parts : List (List Nat)) :
    (joinSegments parts).length = (parts.map fun raw => raw.length + 1).sum := by
  induction parts with
  | nil => rfl
  | cons raw rest ih =>
    simp only [joinSegments, List.length_append, List.length_cons, List.map_cons, List.sum_cons]
    rw [ih]
    omega

theorem flattenLength (forms : List Formula) :
    forms.flatten.length = (forms.map List.length).sum := by
  induction forms with
  | nil => rfl
  | cons first rest ih => simp [List.length_append, ih]

inductive PartsCorrect (variables : Nat) : List (List Nat) → List Formula → Prop where
  | nil : PartsCorrect variables [] []
  | cons {raw form bytes forms} : parseRows variables raw = some form →
      PartsCorrect variables bytes forms → PartsCorrect variables (raw :: bytes) (form :: forms)

private theorem rowFacts {variables : Nat} {bytes : List Nat} {formula : Formula}
    (checked : parseRows variables bytes = some formula) :
    bytes.all acceptedByte = true ∧ (dataLines bytes).mapM (clause variables) = some formula := by
  unfold parseRows at checked
  split at checked <;> simp_all

private theorem headerFacts {bytes : List Nat} {variables rows : Nat}
    (checked : parseHeader bytes = some (variables, rows)) :
    bytes.all acceptedByte = true ∧
      ∃ tokens, dataLines bytes = [tokens] ∧ dimensions tokens = some (variables, rows) := by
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
  next rejected => simp at checked

private theorem all_parts_decoded {variables : Nat} {raws : List (List Nat)}
    {forms : List Formula} (checked : PartsCorrect variables raws forms) :
    (joinSegments raws).all acceptedByte = true ∧
      (dataLines (joinSegments raws)).mapM (clause variables) = some forms.flatten := by
  induction checked with
  | nil => exact ⟨rfl, rfl⟩
  | cons accepted remaining ih =>
    obtain ⟨ascii, given⟩ := rowFacts accepted
    obtain ⟨restAscii, restGiven⟩ := ih
    constructor
    · simp [joinSegments, List.all_append, ascii, restAscii, acceptedByte]
    · simp [joinSegments, dataLines_append_newline, List.mapM_append, given, restGiven]

private theorem mappedLength {α β : Type} {f : α → Option β} {source : List α} {result : List β}
    (mapped : source.mapM f = some result) : result.length = source.length := by
  induction source generalizing result with
  | nil => simp at mapped; subst result; rfl
  | cons head rest ih =>
    rw [List.mapM_cons] at mapped
    cases hh : f head with
    | none => simp [hh] at mapped
    | some val =>
      cases hr : rest.mapM f with
      | none => simp [hh, hr] at mapped
      | some tail =>
        simp [hh, hr] at mapped
        subst result
        simp [ih hr]

theorem parseFile_joinSegments {header : List Nat} {parts : List (List Nat)}
    {forms : List Formula} {variables rows : Nat}
    (headerChecked : parseHeader header = some (variables, rows))
    (checked : PartsCorrect variables parts forms) (lengthRows : forms.flatten.length = rows)
    (lengthBytes : (joinSegments (header :: parts)).length ≤ 4 * 1024 * 1024) :
    parseFile (joinSegments (header :: parts)) = some (variables, forms.flatten) := by
  obtain ⟨ascii, terms, headerTokens, numbers⟩ := headerFacts headerChecked
  obtain ⟨restAscii, decoded⟩ := all_parts_decoded checked
  have asciiFile : (joinSegments (header :: parts)).all acceptedByte = true := by
    simp [joinSegments, List.all_append, ascii, restAscii, acceptedByte]
  have tokenFile : dataLines (joinSegments (header :: parts)) =
      terms :: dataLines (joinSegments parts) := by
    simp [joinSegments, dataLines_append_newline, headerTokens]
  have actualRows : (dataLines (joinSegments parts)).length = rows :=
    (mappedLength decoded).symm.trans lengthRows
  have bounded : ¬ (joinSegments (header :: parts)).length > 4 * 1024 * 1024 :=
    Nat.not_lt_of_ge lengthBytes
  simp [parseFile, bounded, asciiFile, tokenFile, numbers, actualRows, decoded]

end TruthHarness.Dimacs
