
abbrev RationalLabeledArc (n : Nat) := Fin n × Fin n × Rat

def rationalEdgeMatrix {n : Nat} (arcs : List (RationalLabeledArc n)) (i j : Fin n) : Rat :=
  arcs.foldr (fun arc total => (if arc.1 = i ∧ arc.2.1 = j then arc.2.2 else 0) + total) 0

def rationalEdgeTotal {n : Nat} (suffix : Fin n → Rat) (arcs : List (RationalLabeledArc n)) (i : Fin n) : Rat :=
  arcs.foldr (fun arc total => (if arc.1 = i then arc.2.2 * suffix arc.2.1 else 0) + total) 0

def rationalLabeledPath {Symbol : Type} {n : Nat}
    (edges : Symbol → List (RationalLabeledArc n)) (final : Fin n → Rat) (word : List Symbol) : Fin n → Rat :=
  word.foldr (fun head continuation => rationalEdgeTotal continuation (edges head)) final

theorem rational_labeled_path_automata {Symbol : Type} {n : Nat}
    (edges : Symbol → List (RationalLabeledArc n)) (initial final : Fin n → Rat) (word : List Symbol) :
    rationalAutomataOutput (rationalAutomataRun (fun a => rationalEdgeMatrix (edges a)) initial word) final =
      rationalAutomataOutput initial (rationalLabeledPath edges final word) := by
  sorry
