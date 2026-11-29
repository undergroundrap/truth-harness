def bflowWireArc (arc : BFlowArc) : String :=
  toString arc.source ++ " " ++ toString arc.target ++ " " ++
    toString arc.lower ++ " " ++ toString arc.upper ++ " " ++ toString arc.cost ++ "\n"

def bflowWireHeader (vertices arcs : Nat) (balances : Array Int) : List String :=
  (toString vertices ++ " " ++ toString arcs ++ "\n") ::
    balances.toList.map (fun balance => toString balance ++ "\n")

def bflowWireText (vertices : List Nat) (arcs : List BFlowArc) (balances : Array Int) : String :=
  String.join (bflowWireHeader vertices.length arcs.length balances ++ arcs.map bflowWireArc)
