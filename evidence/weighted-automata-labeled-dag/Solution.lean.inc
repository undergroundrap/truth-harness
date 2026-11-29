
abbrev RationalLabeledArc (n : Nat) := Fin n × Fin n × Rat

def rationalEdgeMatrix {n : Nat} (arcs : List (RationalLabeledArc n)) (i j : Fin n) : Rat :=
  arcs.foldr (fun arc total => (if arc.1 = i ∧ arc.2.1 = j then arc.2.2 else 0) + total) 0

def rationalEdgeTotal {n : Nat} (suffix : Fin n → Rat) (arcs : List (RationalLabeledArc n)) (i : Fin n) : Rat :=
  arcs.foldr (fun arc total => (if arc.1 = i then arc.2.2 * suffix arc.2.1 else 0) + total) 0

def rationalLabeledPath {Symbol : Type} {n : Nat}
    (edges : Symbol → List (RationalLabeledArc n)) (final : Fin n → Rat) (word : List Symbol) : Fin n → Rat :=
  word.foldr (fun head continuation => rationalEdgeTotal continuation (edges head)) final

private theorem rational_edge_accumulation {n : Nat}
    (edges : List (RationalLabeledArc n)) (tail : Fin n → Rat) (i : Fin n) :
    rationalAutomataOutput (rationalEdgeMatrix edges i) tail = rationalEdgeTotal tail edges i := by
  induction edges with
  | nil =>
    change rationalRowSum (fun j : Fin n => 0 * tail j) = 0
    simp only [Rat.zero_mul, rat_rows_zero]
  | cons arc rest previous =>
    obtain ⟨u, v, weight⟩ := arc
    change rationalRowSum (fun j => ((if u = i ∧ v = j then weight else 0) +
      rationalEdgeMatrix rest i j) * tail j) =
      (if u = i then weight * tail v else 0) + rationalEdgeTotal tail rest i
    simp only [Rat.add_mul, rat_rows_add]
    change rationalRowSum (fun j => (if u = i ∧ v = j then weight else 0) * tail j) +
      rationalAutomataOutput (rationalEdgeMatrix rest i) tail = _
    rw [previous]
    congr 1
    by_cases source : u = i
    · have term : (fun j : Fin n => (if u = i ∧ v = j then weight else 0) * tail j) =
          (fun j => if j = v then weight * tail j else 0) := by
        funext j
        by_cases destination : j = v
        · simp [source, destination]
        · simp [source, destination, Ne.symm destination, Rat.zero_mul]
      rw [term, rat_rows_single]
      simp [source]
    · simp [source, Rat.zero_mul, rat_rows_zero]

theorem rational_labeled_path_automata {Symbol : Type} {n : Nat}
    (edges : Symbol → List (RationalLabeledArc n)) (initial final : Fin n → Rat) (word : List Symbol) :
    rationalAutomataOutput (rationalAutomataRun (fun a => rationalEdgeMatrix (edges a)) initial word) final =
      rationalAutomataOutput initial (rationalLabeledPath edges final word) := by
  rw [rational_column_output]
  congr 1
  induction word with
  | nil => rfl
  | cons head tail previous =>
    funext i
    change rationalAutomataOutput (rationalEdgeMatrix (edges head) i)
      (rationalAutomataColumn (fun a => rationalEdgeMatrix (edges a)) final tail) =
      rationalEdgeTotal (rationalLabeledPath edges final tail) (edges head) i
    rw [previous]
    exact rational_edge_accumulation _ _ _
