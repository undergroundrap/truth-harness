
structure WeightedWireModel (letters states : Nat) where
  initial : Fin states → Rat
  transitions : Fin letters → Fin states → Fin states → Rat
  final : Fin states → Rat

structure WeightedWireCostCertificate (letters states rank : Nat) where
  digest : String
  word : List (Fin letters)
  cost : Nat
  tags : Fin rank → Nat
  basis : Fin rank → Fin states → Rat
  start : Fin rank → Rat
  closure : Fin letters → Fin rank → Fin rank → Rat

def weightedWireQuote (value : String) : String := "\"" ++ value ++ "\""

def weightedWireArray (entries : List String) : String :=
  "[" ++ ",".intercalate entries ++ "]"

def weightedWireRow {n : Nat} (row : Fin n → Rat) : String :=
  weightedWireArray (List.ofFn (fun i => weightedWireQuote (toString (row i))))

def weightedWireMatrix {n m : Nat} (matrix : Fin n → Fin m → Rat) : String :=
  weightedWireArray (List.ofFn (fun i => weightedWireRow (matrix i)))

def weightedWireModelJson {letters n : Nat} (model : WeightedWireModel letters n) : String :=
  "{\"initial\":" ++ weightedWireRow model.initial ++
    ",\"transitions\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireMatrix (model.transitions a))) ++
    ",\"final\":" ++ weightedWireRow model.final ++ "}"

def weightedWireQueryJson {letters l r : Nat} (alphabet : Fin letters → String)
    (left : WeightedWireModel letters l) (right : WeightedWireModel letters r)
    (prices : Fin letters → Nat) : String :=
  "{\"schema_version\":\"truth-harness.weighted-automata-equivalence.v0\",\"alphabet\":" ++
    weightedWireArray (List.ofFn (fun a => weightedWireQuote (alphabet a))) ++
    ",\"left\":" ++ weightedWireModelJson left ++ ",\"right\":" ++ weightedWireModelJson right ++
    ",\"letter_costs\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireQuote (toString (prices a)))) ++ "}\n"

def weightedWireCertificateJson {letters n rank : Nat} (alphabet : Fin letters → String)
    (prices : Fin letters → Nat) (certificate : WeightedWireCostCertificate letters n rank) : String :=
  "{\"schema_version\":\"truth-harness.weighted-automata-equivalence-certificate.v0\",\"query_sha256\":" ++
    weightedWireQuote certificate.digest ++ ",\"kind\":\"cost-word\",\"word\":" ++
    weightedWireArray (certificate.word.map (fun a => weightedWireQuote (alphabet a))) ++
    ",\"cost\":" ++ weightedWireQuote (toString certificate.cost) ++ ",\"tags\":" ++
    weightedWireArray (List.ofFn (fun i => weightedWireQuote (toString (certificate.tags i)))) ++
    ",\"basis\":" ++ weightedWireMatrix certificate.basis ++ ",\"initial_coordinates\":" ++ weightedWireRow certificate.start ++
    ",\"transition_coordinates\":" ++ weightedWireArray (List.ofFn (fun a => weightedWireArray
      (List.ofFn (fun i => if certificate.tags i + prices a < certificate.cost then
        weightedWireRow (certificate.closure a i) else "null")))) ++ "}\n"

def weightedWireValue {letters n : Nat} (model : WeightedWireModel letters n) (word : List (Fin letters)) : Rat :=
  rationalAutomataOutput (rationalAutomataRun model.transitions model.initial word) model.final
