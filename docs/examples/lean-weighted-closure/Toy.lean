import Finite

namespace ThreeState
open WeightedClosure

inductive State where | a | b | g
  deriving DecidableEq
inductive Move where | cheap | dear
  deriving DecidableEq

def cost : Move → Nat
  | .cheap => 1
  | .dear => 2

def next : State → Move → Option State
  | .a, _ => some .b
  | .b, .cheap => some .b
  | .b, .dear => some .g
  | .g, _ => none

def goal (s : State) : Bool := decide (s = .g)
def actions : List Move := [.cheap, .dear]
def rows : List (State × Nat) := [(.a, 0), (.b, 1)]
def withGoal : List (State × Nat) := rows ++ [(.g, 3)]
def edge (s : State) (a : Move) (t : State) : Prop := next s a = some t

theorem allActions (a : Move) : a ∈ actions := by cases a <;> decide

theorem budgetTwoCovered : checkCoverage next cost actions 2 rows = true := by decide +kernel
theorem budgetTwoSafe : checkSafe goal rows = true := by decide +kernel

theorem budgetTwoExcludes (run : Walk edge .a moves last)
    (affordable : total cost moves ≤ 2) : ¬ goal last = true :=
  excludes (coverage_sound allActions budgetTwoCovered) (safe_sound budgetTwoSafe)
    (by decide) run affordable

theorem dearArrival : Walk edge .a [.dear] .b := .cons rfl (.nil State.b)
theorem dearArrivalUsesCheaperLabel :
    (.b, 1) ∈ rows ∧ 1 < total cost [.dear] ∧ (.b, 2) ∉ rows := by
  decide +kernel

theorem budgetThreeMissing : checkCoverage next cost actions 3 rows = false := by decide +kernel
theorem omittedRequiredEdge :
    (.b, 1) ∈ rows ∧ next .b .dear = some .g ∧
      1 + cost .dear ≤ 3 ∧ hasLabel rows .g 3 = false := by
  decide +kernel

theorem budgetThreeWithGoalCovered :
    checkCoverage next cost actions 3 withGoal = true := by decide +kernel
theorem budgetThreeWithGoalUnsafe : checkSafe goal withGoal = false := by decide +kernel
theorem actualGoalAtThree :
    Walk edge .a [.cheap, .dear] .g ∧ total cost [.cheap, .dear] = 3 ∧ goal .g = true :=
  ⟨.cons rfl (.cons rfl (.nil State.g)), rfl, rfl⟩

#print axioms WeightedClosure.label_at_prefix
#print axioms WeightedClosure.excludes
#print axioms ThreeState.budgetTwoExcludes
#print axioms ThreeState.dearArrivalUsesCheaperLabel
#print axioms ThreeState.budgetThreeMissing
#print axioms ThreeState.omittedRequiredEdge
#print axioms ThreeState.budgetThreeWithGoalCovered
#print axioms ThreeState.budgetThreeWithGoalUnsafe
#print axioms ThreeState.actualGoalAtThree

end ThreeState
