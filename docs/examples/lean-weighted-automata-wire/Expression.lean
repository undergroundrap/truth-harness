
def rationalExpressionSymbolJson {letters : Nat} (alphabet : Fin letters → String) :
    RationalWordExpression (Fin letters) → String
  | .scalar value => "{\"op\":\"scalar\",\"value\":" ++ weightedWireQuote (toString value) ++ "}"
  | .letter letter weight => "{\"op\":\"letter\",\"symbol\":" ++ weightedWireQuote (alphabet letter) ++
      ",\"weight\":" ++ weightedWireQuote (toString weight) ++ "}"
  | .add x y => "{\"op\":\"add\",\"terms\":" ++ weightedWireArray
      [rationalExpressionSymbolJson alphabet x, rationalExpressionSymbolJson alphabet y] ++ "}"
  | .concat x y => "{\"op\":\"concat\",\"factors\":" ++ weightedWireArray
      [rationalExpressionSymbolJson alphabet x, rationalExpressionSymbolJson alphabet y] ++ "}"
  | .star body => "{\"op\":\"star\",\"body\":" ++ rationalExpressionSymbolJson alphabet body ++ "}"

def rationalExpressionQueryJson {letters : Nat} (alphabet : Fin letters → String)
    (left right : RationalWordExpression (Fin letters)) : String :=
  "{\"schema_version\":\"truth-harness.weighted-word-expression.v0\",\"alphabet\":" ++
    weightedWireArray (List.ofFn (fun a => weightedWireQuote (alphabet a))) ++
    ",\"left\":" ++ rationalExpressionSymbolJson alphabet left ++
    ",\"right\":" ++ rationalExpressionSymbolJson alphabet right ++ "}\n"
