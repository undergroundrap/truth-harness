def rwLeftEdges (edges : List RegularWireArc) (cut : Nat) :=
  edges.filter fun arc => decide (arc.wire.destination ≤ cut)

def rwRightEdges (edges : List RegularWireArc) (cut : Nat) :=
  edges.filter fun arc => decide (cut < arc.wire.origin)

private theorem rw_project_right {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (cut : Nat) (bound : cut < source)
    (forward : ∀ arc, arc ∈ edges → arc.wire.origin < arc.wire.destination) :
    RegularWirePath (rwRightEdges edges cut) alphabet dfa lane source start target finish vertices cost := by
  induction route with
  | stop vertex state => exact .stop vertex state
  | advance u v target start finish symbol fee suffix mask tail listed owns valid rest ih =>
    have member : ⟨⟨u, v, fee, mask⟩, symbol⟩ ∈ rwRightEdges edges cut := by simp [rwRightEdges, listed, bound]
    exact .advance u v target start finish symbol fee suffix mask tail member owns valid
      (ih (Nat.lt_trans bound (forward _ listed)))

theorem rw_split_at_mandatory_bridge {edges : List RegularWireArc} {alphabet : List String} {dfa : RegularWireDFA}
    {lane source start target finish : Nat} {vertices : List Nat} {cost : Int}
    (route : RegularWirePath edges alphabet dfa lane source start target finish vertices cost)
    (cut : Nat) (startsBefore : source ≤ cut) (endsAfter : cut < target) (bridge : RegularWireArc)
    (unique : ∀ arc, arc ∈ edges → mwOwns lane arc.wire = true →
      arc.wire.origin ≤ cut ∧ cut < arc.wire.destination → arc = bridge)
    (forward : ∀ arc, arc ∈ edges → arc.wire.origin < arc.wire.destination) :
    ∃ left right leftCost rightCost entry,
      RegularWirePath (rwLeftEdges edges cut) alphabet dfa lane source start bridge.wire.origin entry left leftCost ∧
      RegularWirePath (rwRightEdges edges cut) alphabet dfa lane bridge.wire.destination
        (rwNext alphabet dfa entry bridge.symbol) target finish right rightCost ∧
      vertices = left ++ right ∧ cost = leftCost + bridge.wire.cost + rightCost := by
  induction route with
  | stop vertex state => omega
  | advance u v target initial finish symbol fee suffix mask tail listed owns valid rest ih =>
    by_cases before : v ≤ cut
    · obtain ⟨left, right, base, next, entry, routeLeft, routeRight, pieces, value⟩ := ih before endsAfter
      have member : ⟨⟨u, v, fee, mask⟩, symbol⟩ ∈ rwLeftEdges edges cut := by simp [rwLeftEdges, listed, before]
      exact ⟨u :: left, right, fee + base, next, entry,
        .advance u v bridge.wire.origin initial entry symbol fee base mask left member owns valid routeLeft,
        routeRight, by simp [pieces], by omega⟩
    · have crossing : cut < v := Nat.lt_of_not_ge before
      have same : ⟨⟨u, v, fee, mask⟩, symbol⟩ = bridge := unique _ listed owns ⟨startsBefore, crossing⟩
      subst bridge
      exact ⟨[u], tail, 0, suffix, initial, .stop u initial,
        rw_project_right rest cut crossing forward, rfl, by simp⟩

def rwRunWord (alphabet : List String) (dfa : RegularWireDFA) (state : Nat) : List String → Nat
  | [] => state
  | symbol :: rest => rwRunWord alphabet dfa (rwNext alphabet dfa state symbol) rest

theorem rw_cyclic_state_of_word (alphabet : List String) (dfa : RegularWireDFA) (width : Nat)
    (positive : 0 < width) (advance : String → Nat)
    (translation : ∀ state, state < width → ∀ letter, rwNext alphabet dfa state letter = (state + advance letter) % width)
    (state : Nat) (inRange : state < width) (word : List String) :
    rwRunWord alphabet dfa state word = (state + (word.map advance).sum) % width := by
  induction word generalizing state with
  | nil => simpa [rwRunWord] using (Nat.mod_eq_of_lt inRange).symm
  | cons symbol rest ih =>
    rw [rwRunWord, translation state inRange symbol, ih _ (Nat.mod_lt _ positive)]
    simp [Nat.mod_add_mod, Nat.add_assoc]

theorem rw_four_block_mod_three_floor (f0 f1 f2 : Nat)
    (bounded : f0 ≤ 4 ∧ f1 ≤ 4 ∧ f2 ≤ 4) (someFallback : 4 ≤ f0 + f1 + f2)
    (accepted : f0 % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0) :
    15 ≤ f0 + 4 * f1 + 7 * f2 := by omega

theorem rw_four_block_edited_bridge_floor (f0 f1 f2 : Nat)
    (bounded : f0 ≤ 4 ∧ f1 ≤ 4 ∧ f2 ≤ 4) (someFallback : 4 ≤ f0 + f1 + f2)
    (accepted : (f0 + 1) % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0) :
    14 ≤ f0 + 4 * f1 + 7 * f2 := by omega

theorem rw_seven_block_mod_three_floor (f0 f1 f2 : Nat)
    (bounded : f0 ≤ 7 ∧ f1 ≤ 7 ∧ f2 ≤ 7) (someFallback : 7 ≤ f0 + f1 + f2)
    (accepted : f0 % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0) :
    18 ≤ f0 + 4 * f1 + 7 * f2 := by omega

theorem rw_residue_floor_suite :
    (∀ f0 f1 f2 : Nat, f0 ≤ 4 ∧ f1 ≤ 4 ∧ f2 ≤ 4 → 4 ≤ f0 + f1 + f2 →
      f0 % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0 → 15 ≤ f0 + 4 * f1 + 7 * f2) ∧
    (∀ f0 f1 f2 : Nat, f0 ≤ 4 ∧ f1 ≤ 4 ∧ f2 ≤ 4 → 4 ≤ f0 + f1 + f2 →
      (f0 + 1) % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0 → 14 ≤ f0 + 4 * f1 + 7 * f2) ∧
    (∀ f0 f1 f2 : Nat, f0 ≤ 7 ∧ f1 ≤ 7 ∧ f2 ≤ 7 → 7 ≤ f0 + f1 + f2 →
      f0 % 3 = 0 ∧ f1 % 3 = 0 ∧ f2 % 3 = 0 → 18 ≤ f0 + 4 * f1 + 7 * f2) := by
  exact ⟨rw_four_block_mod_three_floor, rw_four_block_edited_bridge_floor, rw_seven_block_mod_three_floor⟩
