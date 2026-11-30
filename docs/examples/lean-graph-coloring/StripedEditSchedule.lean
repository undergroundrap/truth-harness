namespace TruthHarness.Coloring

private theorem shift_left_or (a b n : Nat) : (a ||| b) <<< n = (a <<< n) ||| (b <<< n) := by
  apply Nat.eq_of_testBit_eq
  intro i
  simp only [Nat.testBit_shiftLeft, Nat.testBit_or]
  cases decide (i ≥ n) <;> rfl

theorem packSchedule_append (left right : List Bool) :
    packSchedule (left ++ right) = packSchedule left ||| (packSchedule right <<< left.length) := by
  induction left with
  | nil => simp [packSchedule]
  | cons bit tail ih =>
    simp only [List.cons_append, packSchedule, ih, shift_left_or, List.length_cons, Nat.shiftLeft_add]
    rw [Nat.or_assoc, Nat.or_assoc, Nat.or_comm _ bit.toNat]

def stripedEdits (neighbors : List Nat) (removals : List (List Nat)) : List EditCase :=
  (removals.map fun row => List.zipWith EditCase.mk row neighbors).flatten

private theorem zip_neighbors (removals neighbors : List Nat) (width : removals.length = neighbors.length)
    (label : Nat) : (List.zipWith EditCase.mk removals neighbors).map
      (fun edit => edit.newNeighbors.testBit label) = neighbors.map (·.testBit label) := by
  induction removals generalizing neighbors with
  | nil => cases neighbors <;> simp_all
  | cons first tail ih =>
    cases neighbors with
    | nil => simp at width
    | cons firstNeighbor tailNeighbors =>
      simp [ih tailNeighbors (Nat.succ.inj width)]

def repeatSchedule (width word : Nat) : Nat → Nat
  | 0 => 0
  | rows + 1 => word ||| (repeatSchedule width word rows <<< width)

private theorem repeatSchedule_zero (width rows : Nat) : repeatSchedule width 0 rows = 0 := by
  induction rows with
  | zero => rfl
  | succ rows ih => simp [repeatSchedule, ih]

def packedStripes (neighbors : List Nat) (rows label : Nat) : Nat :=
  let pattern := packSchedule (neighbors.map (·.testBit label))
  if pattern = 0 then 0 else repeatSchedule neighbors.length pattern rows

theorem packedStripes_eq (neighbors : List Nat) (rows label : Nat) :
    packedStripes neighbors rows label =
      repeatSchedule neighbors.length (packSchedule (neighbors.map (·.testBit label))) rows := by
  dsimp [packedStripes]
  split
  · simp_all [repeatSchedule_zero]
  · rfl

theorem striped_neighbors {vertices : Nat} (neighbors : List Nat) (removals : List (List Nat))
    (width : ∀ row ∈ removals, row.length = neighbors.length) (v : Fin vertices) :
    newNeighbor (stripedEdits neighbors removals) v =
      repeatSchedule neighbors.length (packSchedule (neighbors.map (·.testBit v.val))) removals.length := by
  induction removals with
  | nil => rfl
  | cons row tail ih =>
    have head := zip_neighbors row neighbors (width row List.mem_cons_self) v.val
    have rest := ih (fun next mem => width next (List.mem_cons_of_mem row mem))
    change packSchedule
      ((List.zipWith EditCase.mk row neighbors ++ stripedEdits neighbors tail).map
        (fun edit => edit.newNeighbors.testBit v.val)) = _
    simp only [List.map_append, packSchedule_append, head, List.length_map, List.length_cons, repeatSchedule]
    rw [← newNeighbor, rest]

def checkedStripedSchedule {vertices : Nat} (neighbors : List Nat) (removals : List (List Nat))
    (removed count : Nat) (retained adjacent : Fin vertices → Nat) (v : Fin vertices) : Bool :=
  let cases := stripedEdits neighbors removals
  decide (retained v = if removed.testBit v.val then keeps cases v else 2 ^ count - 1) &&
    decide (adjacent v = packedStripes neighbors removals.length v.val)

theorem checked_striped_schedule_sound {vertices : Nat} (neighbors : List Nat) (removals : List (List Nat))
    (removed count : Nat) (retained adjacent : Fin vertices → Nat) (v : Fin vertices)
    (removedExact : removed = removedUnion (stripedEdits neighbors removals))
    (countExact : count = (stripedEdits neighbors removals).length)
    (width : ∀ row ∈ removals, row.length = neighbors.length)
    (checked : checkedStripedSchedule neighbors removals removed count retained adjacent v = true) :
    retained v = keeps (stripedEdits neighbors removals) v ∧
      adjacent v = newNeighbor (stripedEdits neighbors removals) v := by
  subst removed
  subst count
  simp only [checkedStripedSchedule, Bool.and_eq_true, decide_eq_true_eq] at checked
  refine ⟨?_, ?_⟩
  · cases bit : (removedUnion (stripedEdits neighbors removals)).testBit v.val
    · simpa [bit, keeps_unaffected _ v bit] using checked.1
    · simpa [bit] using checked.1
  · exact checked.2.trans ((packedStripes_eq neighbors removals.length v.val).trans
      (striped_neighbors neighbors removals width v).symm)

end TruthHarness.Coloring
