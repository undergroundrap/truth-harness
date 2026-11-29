def rwExactSuffixCount {State : Type} (finish : State → Option Int) :
    List (State → List (State × Int)) → State → Int → Nat
  | [], state, total => if finish state = some total then 1 else 0
  | moves :: rest, state, total =>
    ((moves state).map fun step => rwExactSuffixCount finish rest step.1 (total - step.2)).sum

private theorem rw_sum_map_agrees {α : Type} (items : List α) (f g : α → Nat)
    (agree : ∀ x ∈ items, f x = g x) : (items.map f).sum = (items.map g).sum := by
  induction items with
  | nil => rfl
  | cons x tail ih =>
    simp only [List.map_cons, List.sum_cons]
    rw [agree x (by simp), ih (fun y present => agree y (List.mem_cons_of_mem _ present))]

private theorem rw_sum_map_zero {α : Type} (items : List α) (f : α → Nat)
    (zero : ∀ x ∈ items, f x = 0) : (items.map f).sum = 0 := by
  induction items with
  | nil => rfl
  | cons x tail ih =>
    simp only [List.map_cons, List.sum_cons]
    rw [zero x (by simp), ih (fun y present => zero y (List.mem_cons_of_mem _ present))]

theorem rw_unattainable_count_zero {State : Type} (finish : State → Option Int)
    (stages : List (State → List (State × Int))) (state : State) (total : Int)
    (impossible : ¬ RWAcceptedSuffix finish stages state total) :
    rwExactSuffixCount finish stages state total = 0 := by
  induction stages generalizing state total with
  | nil =>
    have absent : finish state ≠ some total := fun terminal => impossible (RWAcceptedSuffix.stop terminal)
    simp [rwExactSuffixCount, absent]
  | cons moves rest ih =>
    unfold rwExactSuffixCount
    apply rw_sum_map_zero
    intro step found
    apply ih step.1 (total - step.2)
    intro tail
    have combined := RWAcceptedSuffix.step (moves := moves) (state := state) (next := step.1) (charge := step.2)
      (by simpa only [Prod.eta] using found) tail
    apply impossible
    have exactSum : step.2 + (total - step.2) = total := by omega
    simpa only [exactSum] using combined

def rwCountCell {State : Type} [DecidableEq State] (row : List (State × Nat)) (state : State) : Nat :=
  ((row.find? fun entry => decide (entry.1 = state)).map Prod.snd).getD 0

def rwTightCount {State : Type} [DecidableEq State] (nextFloor : State → Option (Option Int))
    (nextCount : State → Nat) (bound : Option Int) (move : State × Int) : Nat :=
  match bound, nextFloor move.1 with
  | some floor, some (some tail) => if floor = move.2 + tail then nextCount move.1 else 0
  | _, _ => 0

def rwTightEnd (bound final : Option Int) : Nat :=
  match bound with
  | none => 0
  | some cost => if final = some cost then 1 else 0

def rwTightEntryCheck {State : Type} [DecidableEq State] (moves : State → List (State × Int))
    (next : List (State × Option Int)) (currentCount nextCount : List (State × Nat))
    (entry : State × Option Int) : Bool :=
  decide (rwCountCell currentCount entry.1 =
    ((moves entry.1).map (rwTightCount (rwPartialCell next) (rwCountCell nextCount) entry.2)).sum)

def rwTightCheck {State : Type} [DecidableEq State] (finish : State → Option Int) :
    List (State → List (State × Int)) → List (List (State × Option Int)) → List (List (State × Nat)) → Bool
  | [], [floor], [count] => floor.all fun entry =>
      decide (rwCountCell count entry.1 = rwTightEnd entry.2 (finish entry.1))
  | moves :: rest, floor :: next :: tail, count :: follow :: later =>
    floor.all (rwTightEntryCheck moves next count follow) &&
      rwTightCheck finish rest (next :: tail) (follow :: later)
  | _, _, _ => false

theorem rw_sparse_tight_count_sound {State : Type} [DecidableEq State]
    (finish : State → Option Int) (stages : List (State → List (State × Int)))
    (floor : List (State × Option Int)) (remaining : List (List (State × Option Int)))
    (count : List (State × Nat)) (laterCounts : List (List (State × Nat)))
    (floorChecked : rwPartialCheck finish stages (floor :: remaining) = true)
    (countChecked : rwTightCheck finish stages (floor :: remaining) (count :: laterCounts) = true)
    (state : State) (bound : Int) (found : rwPartialCell floor state = some (some bound)) :
    rwExactSuffixCount finish stages state bound = rwCountCell count state := by
  induction stages generalizing floor remaining count laterCounts state bound with
  | nil =>
    cases remaining with
    | cons next rest => simp [rwPartialCheck] at floorChecked
    | nil =>
      cases laterCounts with
      | cons next rest => simp [rwTightCheck] at countChecked
      | nil =>
        have member := rw_partial_cell_member floor state (some bound) found
        have checked := List.all_eq_true.mp countChecked (state, some bound) member
        exact (of_decide_eq_true checked).symm
  | cons moves rest ih =>
    cases remaining with
    | nil => simp [rwPartialCheck] at floorChecked
    | cons next tail =>
      cases laterCounts with
      | nil => simp [rwTightCheck] at countChecked
      | cons nextCount later =>
        simp only [rwPartialCheck, Bool.and_eq_true] at floorChecked
        simp only [rwTightCheck, Bool.and_eq_true] at countChecked
        have member := rw_partial_cell_member floor state (some bound) found
        have floorRow := List.all_eq_true.mp floorChecked.1 (state, some bound) member
        unfold rwPartialEntryCheck at floorRow
        have countRow := of_decide_eq_true (List.all_eq_true.mp countChecked.1 (state, some bound) member)
        unfold rwExactSuffixCount
        rw [countRow]
        apply rw_sum_map_agrees
        intro move listed
        have signed := List.all_eq_true.mp floorRow move listed
        cases lookup : rwPartialCell next move.1 with
        | none => simp [lookup] at signed
        | some cell =>
          have floorSound (total : Int) (accepted : RWAcceptedSuffix finish rest move.1 total) :=
            rw_sparse_suffix_sound finish rest next tail floorChecked.2 move.1 cell lookup total accepted
          cases cell with
          | none =>
            simp only [rwTightCount, lookup]
            apply rw_unattainable_count_zero
            intro accepted
            obtain ⟨_, absent, _⟩ := floorSound _ accepted
            cases absent
          | some suffixFloor =>
            have inequality : bound ≤ move.2 + suffixFloor := by
              simpa [lookup, rwFloorStep] using signed
            by_cases tight : bound = move.2 + suffixFloor
            · have residual : bound - move.2 = suffixFloor := by omega
              rw [residual]
              simpa [rwTightCount, lookup, tight] using
                ih next tail nextCount later floorChecked.2 countChecked.2 move.1 suffixFloor lookup
            · simp [rwTightCount, lookup, tight]
              apply rw_unattainable_count_zero
              intro accepted
              obtain ⟨floorValue, valueEq, reaches⟩ := floorSound _ accepted
              have same : suffixFloor = floorValue := Option.some.inj valueEq
              omega

theorem rw_tight_check_cons {State : Type} [DecidableEq State]
    (finish : State → Option Int) (moves : State → List (State × Int))
    (rest : List (State → List (State × Int))) (floor next : List (State × Option Int))
    (remaining : List (List (State × Option Int))) (count nextCount : List (State × Nat))
    (later : List (List (State × Nat)))
    (entries : floor.all (rwTightEntryCheck moves next count nextCount) = true)
    (tail : rwTightCheck finish rest (next :: remaining) (nextCount :: later) = true) :
    rwTightCheck finish (moves :: rest) (floor :: next :: remaining) (count :: nextCount :: later) = true := by
  simp only [rwTightCheck, Bool.and_eq_true]
  exact ⟨entries, tail⟩
