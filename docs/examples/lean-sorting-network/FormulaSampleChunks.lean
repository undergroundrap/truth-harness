namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup

def sampleGroup {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat)
    (sample : Fin tests.length) : Formula :=
  boundaryBlock pre slots tests sample ++ (List.finRange slots).flatMap (transitionBlock n slots tests sample)

def formulaGroups {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) : List Formula :=
  (List.finRange slots).map (selectorBlock n slots tests width) ++
  (List.finRange tests.length).map (sampleGroup pre slots tests) ++
  (List.finRange slots).map (normalizedAt n slots tests)

theorem flatten_formulaGroups {n : Nat} (pre : Network n) (slots : Nat) (tests : List Nat) (width : Nat) :
    (formulaGroups pre slots tests width).flatten = normalizedFormula pre slots tests width := by
  have eachSample : sampleGroup pre slots tests =
      (fun sample => startAt pre slots tests sample ++ finishAt n slots tests sample ++
        (List.finRange slots).flatMap (fun stage =>
          (List.finRange n).flatMap (frameAt n slots tests sample stage) ++
          (List.finRange (actions n).length).flatMap (pairAt n slots tests sample stage))) := by
    funext sample
    simp only [sampleGroup, boundaryBlock, List.append_assoc]
    rfl
  have eachSelector : selectorBlock n slots tests width =
      (fun stage => chooseAt n slots tests stage :: selectorAt n slots tests width stage) := rfl
  simp [formulaGroups, normalizedFormula, sparseFormula, flattenMap, eachSample, eachSelector]


end TruthHarness.Sorting.Trace
