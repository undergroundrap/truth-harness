
namespace TruthHarness.Sorting.SubsetReachability

open TruthHarness.Sorting.Compact

def SuffixCoverage (n slots : Nat) (start finish : Table) : Prop :=
  ∀ (state real : State), state ∈ start.states → Subset state real →
    ∀ tail : Network n, tail.length ≤ slots →
      ∃ final ∈ finish.states, Subset final (real.map (runWords tail))

theorem coverage_of_chain {n : Nat} (start : Table) (levels : List Table)
    (check : chainCheck n start levels = true) :
    SuffixCoverage n levels.length start (endTable start levels) :=
  fun _ _ member contained tail size => covers_tail levels check member contained tail size

theorem coverage_append {n a b : Nat} {start middle finish : Table}
    (first : SuffixCoverage n a start middle) (next : SuffixCoverage n b middle finish) :
    SuffixCoverage n (a + b) start finish := by
  intro state real member contained tail size
  have before : (tail.take a).length ≤ a := by rw [List.length_take]; exact Nat.min_le_left ..
  have after : (tail.drop a).length ≤ b := by
    simp only [List.length_drop]
    omega
  obtain ⟨s, h, small⟩ := first state real member contained (tail.take a) before
  obtain ⟨final, member', good⟩ :=
    next s (real.map (runWords (tail.take a))) h small (tail.drop a) after
  refine ⟨final, member', ?_⟩
  rw [List.map_map] at good
  have same : runWords (tail.drop a) ∘ runWords (tail.take a) = runWords tail := by
    funext code
    rw [Function.comp_apply, ← runWords_append, List.take_append_drop]
  simpa only [same] using good

theorem coverage_lower_bound {n slots : Nat} (pre : Network n) (tests : List Nat) (start finish : Table)
    (init : ∃ initial ∈ start.states, Subset initial (tests.map (runWords pre)))
    (covered : SuffixCoverage n slots start finish)
    (fails : finish.states.all (fun state => !passingState n state) = true) :
    ∀ tail : Network n, tail.length ≤ slots → ¬Sorts Nat.le (pre ++ tail) := by
  intro tail budget sorter
  obtain ⟨s, hs, startSubset⟩ := init
  obtain ⟨target, there, origin⟩ :=
    covered s (tests.map (runWords pre)) hs startSubset tail budget
  have passed : passingState n target = true := by
    rw [passingState, List.all_eq_true]
    intro code observed
    obtain ⟨mid, hm, finalEq⟩ := List.mem_map.mp (origin code observed)
    obtain ⟨initial, _, prefixEq⟩ := List.mem_map.mp hm
    apply passingWord_of_sorted
    rw [← finalEq, ← prefixEq, ← runWords_append, runWords_correct]
    exact sorts_nat_sorts_bits sorter _
  have sought := List.all_eq_true.mp fails target there
  simp [passed] at sought

end TruthHarness.Sorting.SubsetReachability
