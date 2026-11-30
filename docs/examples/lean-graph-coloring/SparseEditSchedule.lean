namespace TruthHarness.Coloring

def wordUnion : List Nat → Nat
  | [] => 0
  | word :: words => word ||| wordUnion words

theorem word_bit_absent {words : List Nat} {index : Nat}
    (absent : (wordUnion words).testBit index = false) {word : Nat} (member : word ∈ words) :
    word.testBit index = false := by
  induction words with
  | nil => simp at member
  | cons first rest ih =>
    simp only [wordUnion, Nat.testBit_or, Bool.or_eq_false_iff] at absent
    rcases List.mem_cons.mp member with rfl | inTail
    · exact absent.1
    · exact ih absent.2 inTail

def removedUnion (cases : List EditCase) : Nat := wordUnion (cases.map EditCase.removed)

def insertedUnion (cases : List EditCase) : Nat := wordUnion (cases.map EditCase.newNeighbors)

theorem keeps_unaffected {vertices : Nat} (cases : List EditCase) (v : Fin vertices)
    (absent : (removedUnion cases).testBit v.val = false) :
    keeps cases v = 2 ^ cases.length - 1 := by
  apply Nat.eq_of_testBit_eq
  intro i
  by_cases within : i < cases.length
  · have member : cases[i].removed ∈ cases.map EditCase.removed :=
      List.mem_map.mpr ⟨cases[i], List.getElem_mem within, rfl⟩
    have noRemoval := word_bit_absent absent member
    rw [testBit_keeps cases v ⟨i, within⟩, Nat.testBit_two_pow_sub_one]
    simp [within, noRemoval]
  · simp [keeps, testBit_packSchedule, within]

theorem no_new_neighbor {vertices : Nat} (cases : List EditCase) (v : Fin vertices)
    (absent : (insertedUnion cases).testBit v.val = false) :
    newNeighbor cases v = 0 := by
  apply Nat.eq_of_testBit_eq
  intro i
  by_cases within : i < cases.length
  · have member : cases[i].newNeighbors ∈ cases.map EditCase.newNeighbors :=
      List.mem_map.mpr ⟨cases[i], List.getElem_mem within, rfl⟩
    rw [testBit_newNeighbor cases v ⟨i, within⟩]
    simpa using word_bit_absent absent member
  · simp [newNeighbor, testBit_packSchedule, List.getElem?_eq_none (Nat.le_of_not_gt within),
      List.getElem?_map]

def checkedSparseSchedule {vertices : Nat} (cases : List EditCase) (removed inserted : Nat)
    (retained adjacent : Fin vertices → Nat) (v : Fin vertices) : Bool :=
  decide (retained v = if removed.testBit v.val then keeps cases v else 2 ^ cases.length - 1) &&
    decide (adjacent v = if inserted.testBit v.val then newNeighbor cases v else 0)

theorem checked_sparse_schedule_sound {vertices : Nat} (cases : List EditCase) (removed inserted : Nat)
    (retained adjacent : Fin vertices → Nat) (v : Fin vertices)
    (removedExact : removed = removedUnion cases) (insertedExact : inserted = insertedUnion cases)
    (checked : checkedSparseSchedule cases removed inserted retained adjacent v = true) :
    retained v = keeps cases v ∧ adjacent v = newNeighbor cases v := by
  subst removed
  subst inserted
  simp only [checkedSparseSchedule, Bool.and_eq_true, decide_eq_true_eq] at checked
  constructor
  · cases bit : (removedUnion cases).testBit v.val
    · simpa [bit, keeps_unaffected cases v bit] using checked.1
    · simpa [bit] using checked.1
  · cases bit : (insertedUnion cases).testBit v.val
    · simpa [bit, no_new_neighbor cases v bit] using checked.2
    · simpa [bit] using checked.2

end TruthHarness.Coloring
