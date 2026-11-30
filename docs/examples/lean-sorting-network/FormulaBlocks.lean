namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup

def selectorBlock (n slots : Nat) (tests : List Nat) (width : Nat) (stage : Fin slots) : Formula :=
  chooseAt n slots tests stage :: selectorAt n slots tests width stage

def boundaryBlock {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat)
    (sample : Fin tests.length) : Formula :=
  startAt pre slots tests sample ++ finishAt n slots tests sample

def transitionBlock (n slots : Nat) (tests : List Nat) (sample : Fin tests.length)
    (stage : Fin slots) : Formula :=
  (List.finRange n).flatMap (frameAt n slots tests sample stage) ++
    (List.finRange (actions n).length).flatMap (pairAt n slots tests sample stage)

def sparseBlocks {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : List Formula :=
  (List.finRange slots).map (selectorBlock n slots tests width) ++
    (List.finRange tests.length).flatMap (fun sample =>
      boundaryBlock pre slots tests sample ::
        (List.finRange slots).map (transitionBlock n slots tests sample))

def normalizedBlocks {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : List Formula :=
  sparseBlocks pre slots tests width ++ (List.finRange slots).map (normalizedAt n slots tests)

private theorem flattenMap {A B : Type} (f : A → List B) (xs : List A) :
    (xs.map f).flatten = xs.flatMap f := by
  induction xs with
  | nil => rfl
  | cons a rest ih => simp [ih]

private theorem flattenFlatMap {A B : Type} (f : A → List (List B)) (xs : List A) :
    (xs.flatMap f).flatten = xs.flatMap (fun a => (f a).flatten) := by
  induction xs with
  | nil => rfl
  | cons a rest ih => simp [ih]

theorem flatten_blocks {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) :
    (sparseBlocks pre slots tests width).flatten = sparseFormula pre slots tests width := by
  simp [sparseBlocks, sparseFormula, boundaryBlock, flattenMap, flattenFlatMap]
  rfl

theorem flatten_normalized_blocks {n : Nat} (pre : Network n) (slots : Nat)
    (tests : List Nat) (width : Nat) :
    (normalizedBlocks pre slots tests width).flatten = normalizedFormula pre slots tests width := by
  simp [normalizedBlocks, normalizedFormula, flatten_blocks, flattenMap]

end TruthHarness.Sorting.Trace
