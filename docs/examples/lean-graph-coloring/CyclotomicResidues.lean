namespace TruthHarness.Cyclotomic

def evaluate (base : Int) : List Int → Int
  | [] => 0
  | coefficient :: tail => coefficient + base * evaluate base tail

def phi42 : List Int := [1, 1, 0, -1, -1, 0, 1, 0, -1, -1, 0, 1, 1]

-- From Φ₄₂(X) = 1 - X * inverse42(X).
def inverse42 : List Int := [-1, 0, 1, 1, 0, -1, 0, 1, 1, 0, -1, -1]

def unitModuloPhi42 (difference : List Int) (denominator : Int) : Prop :=
  ∃ quotient : List Int, ∀ base : Int,
    evaluate base difference * evaluate (evaluate base inverse42) difference - denominator * denominator =
      evaluate base phi42 * evaluate base quotient

def add : List Int → List Int → List Int
  | [], other | other, [] => other
  | a :: as, b :: bs => (a + b) :: add as bs

def multiply : List Int → List Int → List Int
  | [], _ => []
  | a :: as, bs => add (bs.map (a * ·)) (0 :: multiply as bs)

def substitute (value : List Int) : List Int → List Int
  | [] => []
  | a :: as => add [a] (multiply value (substitute value as))

def trim : List Int → List Int
  | [] => []
  | a :: as =>
      match trim as with
      | [] => if a = 0 then [] else [a]
      | b :: bs => a :: b :: bs

def difference (left right : List Int) : List Int := add left (right.map (- ·))

theorem evaluate_add (base : Int) (left right : List Int) :
    evaluate base (add left right) = evaluate base left + evaluate base right := by
  induction left generalizing right with
  | nil => simp [add, evaluate]
  | cons a as ih =>
    cases right with
    | nil => simp [add, evaluate]
    | cons b bs => simp [add, evaluate, ih, Int.mul_add]; omega

theorem evaluate_scale (base scalar : Int) (coefficients : List Int) :
    evaluate base (coefficients.map (scalar * ·)) = scalar * evaluate base coefficients := by
  induction coefficients with
  | nil => simp [evaluate]
  | cons c tail ih =>
    simp only [List.map_cons, evaluate, ih, Int.mul_add, ← Int.mul_assoc]
    rw [Int.mul_comm base scalar]

theorem evaluate_negate (base : Int) (coefficients : List Int) :
    evaluate base (coefficients.map (- ·)) = -evaluate base coefficients := by
  induction coefficients with
  | nil => simp [evaluate]
  | cons c tail ih => simp [evaluate, ih, Int.mul_neg]; omega

theorem evaluate_difference (base : Int) (left right : List Int) :
    evaluate base (difference left right) = evaluate base left - evaluate base right := by
  simp [difference, evaluate_add, evaluate_negate, Int.sub_eq_add_neg]

theorem evaluate_multiply (base : Int) (left right : List Int) :
    evaluate base (multiply left right) = evaluate base left * evaluate base right := by
  induction left with
  | nil => simp [multiply, evaluate]
  | cons a as ih =>
    simp [multiply, evaluate_add, evaluate_scale, evaluate, ih, Int.add_mul, Int.mul_assoc]

theorem evaluate_substitute (base : Int) (value coefficients : List Int) :
    evaluate base (substitute value coefficients) = evaluate (evaluate base value) coefficients := by
  induction coefficients with
  | nil => rfl
  | cons a as ih => simp [substitute, evaluate, evaluate_add, evaluate_multiply, ih]

theorem evaluate_trim (base : Int) (coefficients : List Int) :
    evaluate base (trim coefficients) = evaluate base coefficients := by
  induction coefficients with
  | nil => rfl
  | cons a as ih =>
    unfold trim
    split
    next empty =>
      rw [empty] at ih
      simp [evaluate] at ih
      by_cases zero : a = 0 <;> simp [zero, evaluate, ← ih]
    next b bs found =>
      rw [found] at ih
      simp only [evaluate] at ih ⊢
      rw [← ih]

theorem checked_unit_direction {delta quotient : List Int} {denominator : Int}
    (identity : trim (add (multiply delta (substitute inverse42 delta)) [-(denominator * denominator)]) =
      trim (multiply phi42 quotient)) : unitModuloPhi42 delta denominator := by
  refine ⟨quotient, fun base => ?_⟩
  have h := congrArg (evaluate base) identity
  simpa [evaluate_trim, evaluate_add, evaluate_multiply, evaluate_substitute, evaluate,
    Int.sub_eq_add_neg] using h

theorem evaluate_mod_congr (coefficients : List Int) {left right modulus : Int}
    (same : left % modulus = right % modulus) :
    evaluate left coefficients % modulus = evaluate right coefficients % modulus := by
  induction coefficients with
  | nil => rfl
  | cons c tail ih =>
    simp only [evaluate]
    rw [Int.add_emod c (left * evaluate left tail), Int.add_emod c (right * evaluate right tail)]
    rw [Int.mul_emod left (evaluate left tail), Int.mul_emod right (evaluate right tail), same, ih]

theorem unit_passes_modular_filter {difference : List Int} {denominator base inverse modulus : Int}
    (unit : unitModuloPhi42 difference denominator)
    (root : evaluate base phi42 % modulus = 0)
    (inverseRoot : evaluate base inverse42 % modulus = inverse % modulus) :
    (evaluate base difference * evaluate inverse difference) % modulus = denominator * denominator % modulus := by
  obtain ⟨quotient, equality⟩ := unit
  have zero : (evaluate base phi42 * evaluate base quotient) % modulus = 0 := by
    rw [Int.mul_emod, root]
    simp
  have norm : evaluate base difference * evaluate (evaluate base inverse42) difference =
      denominator * denominator + evaluate base phi42 * evaluate base quotient := by
    have h := equality base
    omega
  have congr := evaluate_mod_congr difference inverseRoot
  calc
    (evaluate base difference * evaluate inverse difference) % modulus =
        (evaluate base difference * evaluate (evaluate base inverse42) difference) % modulus := by
      rw [Int.mul_emod (evaluate base difference) (evaluate inverse difference),
          Int.mul_emod (evaluate base difference) (evaluate (evaluate base inverse42) difference), congr]
    _ = denominator * denominator % modulus := by
      rw [norm, Int.add_emod, zero]
      simp

theorem root_100003 : evaluate 3304 phi42 % 100003 = 0 := by decide +kernel

theorem inverse_100003 : evaluate 3304 inverse42 % 100003 = 24123 % 100003 := by decide +kernel

abbrev Residue := Int × Int

def project (base inverse modulus : Int) (point : List Int) : Residue :=
  (evaluate base point % modulus, evaluate inverse point % modulus)

def residueUnit (modulus denominator : Int) (left right : Residue) : Bool :=
  decide (((left.1 - right.1) * (left.2 - right.2)) % modulus = denominator * denominator % modulus)

theorem projected_unit {left right : List Int} {denominator base inverse modulus : Int}
    (unit : unitModuloPhi42 (difference left right) denominator)
    (root : evaluate base phi42 % modulus = 0)
    (inverseRoot : evaluate base inverse42 % modulus = inverse % modulus) :
    residueUnit modulus denominator (project base inverse modulus left) (project base inverse modulus right) = true := by
  have sameUnit := unit_passes_modular_filter unit root inverseRoot
  rw [evaluate_difference, evaluate_difference] at sameUnit
  unfold residueUnit
  apply decide_eq_true
  simp only [project]
  rw [Int.mul_emod, ← Int.sub_emod, ← Int.sub_emod]
  exact (Int.mul_emod _ _ _).symm.trans sameUnit

def residueRows (modulus denominator : Int) (rows points : List (Nat × Residue)) : List (Nat × Nat) :=
  rows.flatMap fun (u, left) => points.filterMap fun (v, right) =>
    if u < v && residueUnit modulus denominator left right then some (u, v) else none

theorem residueRows_append (modulus denominator : Int) (a b points : List (Nat × Residue)) :
    residueRows modulus denominator (a ++ b) points =
      residueRows modulus denominator a points ++ residueRows modulus denominator b points := by
  simp [residueRows]

def pointResidues (base inverse modulus : Int) (points : List (Nat × List Int)) : List (Nat × Residue) :=
  points.map fun (label, point) => (label, project base inverse modulus point)

theorem pointResidues_flatten (base inverse modulus : Int) (parts : List (List (Nat × List Int))) :
    pointResidues base inverse modulus parts.flatten =
      (parts.map (pointResidues base inverse modulus)).flatten := by
  induction parts with
  | nil => rfl
  | cons first rest ih => simp [pointResidues, List.map_append, ← ih]

theorem residueRows_flatten (modulus denominator : Int) (parts : List (List (Nat × Residue)))
    (points : List (Nat × Residue)) :
    residueRows modulus denominator parts.flatten points =
      (parts.map fun part => residueRows modulus denominator part points).flatten := by
  induction parts with
  | nil => rfl
  | cons first rest ih => simp [residueRows_append, ih]

def exactUnitPair (denominator : Int) (points : List (Nat × List Int)) (edge : Nat × Nat) : Prop :=
  edge.1 < edge.2 ∧ ∃ a b, (edge.1, a) ∈ points ∧ (edge.2, b) ∈ points ∧
    unitModuloPhi42 (difference a b) denominator

theorem exact_unit_pair_in_scan {denominator base inverse modulus : Int} {points : List (Nat × List Int)}
    {edge : Nat × Nat} (root : evaluate base phi42 % modulus = 0)
    (inverseRoot : evaluate base inverse42 % modulus = inverse % modulus)
    (unit : exactUnitPair denominator points edge) :
    (let residues := pointResidues base inverse modulus points
     edge ∈ residueRows modulus denominator residues residues) := by
  obtain ⟨ordered, left, right, leftMem, rightMem, equalNorm⟩ := unit
  dsimp
  unfold residueRows
  apply List.mem_flatMap.mpr
  refine ⟨(edge.1, project base inverse modulus left), List.mem_map.mpr ⟨_, leftMem, rfl⟩, ?_⟩
  apply List.mem_filterMap.mpr
  refine ⟨(edge.2, project base inverse modulus right), List.mem_map.mpr ⟨_, rightMem, rfl⟩, ?_⟩
  simp [ordered, projected_unit equalNorm root inverseRoot]

structure LocatedEdge where
  endpoints : Nat × Nat
  leftPart : Nat
  rightPart : Nat

abbrev PointParts := List (List (Nat × List Int))

def locate (parts : PointParts) (part label : Nat) : Option (Nat × List Int) :=
  (parts[part]?).bind (List.find? (fun point => decide (point.1 = label)))

theorem located_point {parts : PointParts} {part label : Nat} {point : Nat × List Int}
    (found : locate parts part label = some point) : (label, point.2) ∈ parts.flatten := by
  cases located : parts[part]? with
  | none => simp [locate, located] at found
  | some group =>
    have inGroup : group.find? (fun p => decide (p.1 = label)) = some point := by
      simpa [locate, located] using found
    have member := List.mem_of_find?_eq_some inGroup
    have labelTest := List.find?_some inGroup
    have labelEq : point.1 = label := of_decide_eq_true labelTest
    have here : (label, point.2) ∈ group := by simpa [← labelEq] using member
    exact List.mem_flatten.mpr ⟨group, List.mem_iff_getElem?.mpr ⟨part, located⟩, here⟩

def matchesDirection (parts : PointParts) (delta : List Int) (edge : LocatedEdge) : Bool :=
  match locate parts edge.leftPart edge.endpoints.1, locate parts edge.rightPart edge.endpoints.2 with
  | some left, some right => decide (edge.endpoints.1 < edge.endpoints.2 ∧ difference left.2 right.2 = delta)
  | _, _ => false

theorem checked_edges_use_unit_direction {parts : PointParts} {delta : List Int}
    {denominator : Int} {edges : List LocatedEdge} (unit : unitModuloPhi42 delta denominator)
    (checked : edges.all (matchesDirection parts delta) = true) :
    ∀ edge ∈ edges.map LocatedEdge.endpoints, exactUnitPair denominator parts.flatten edge := by
  intro edge member
  obtain ⟨located, inGroup, rfl⟩ := List.mem_map.mp member
  have same := (List.all_eq_true.mp checked) located inGroup
  unfold matchesDirection at same
  split at same
  next left right lFound rFound =>
    obtain ⟨ordered, deltaEq⟩ := of_decide_eq_true same
    exact ⟨ordered, left.2, right.2, located_point lFound, located_point rFound, deltaEq.symm ▸ unit⟩
  next => contradiction

def edgeAt (groups : List (List (Nat × Nat))) (index : Nat × Nat) : Option (Nat × Nat) :=
  (groups[index.1]?).bind (fun group => group[index.2]?)

private theorem edgeAt_member {groups : List (List (Nat × Nat))} {index edge : Nat × Nat}
    (found : edgeAt groups index = some edge) : edge ∈ groups.flatten := by
  cases selected : groups[index.1]? with
  | none => simp [edgeAt, selected] at found
  | some group =>
    have member : group[index.2]? = some edge := by simpa [edgeAt, selected] using found
    exact List.mem_flatten.mpr ⟨group, List.mem_iff_getElem?.mpr ⟨index.1, selected⟩,
      List.mem_iff_getElem?.mpr ⟨index.2, member⟩⟩

def checkEdgeCoverage (groups : List (List (Nat × Nat))) : List (Nat × Nat) → List (Nat × Nat) → Bool
  | [], [] => true
  | edge :: edges, index :: indices =>
      decide (edgeAt groups index = some edge) && checkEdgeCoverage groups edges indices
  | _, _ => false

theorem checked_edge_coverage {groups : List (List (Nat × Nat))} {edges indices : List (Nat × Nat)}
    (checked : checkEdgeCoverage groups edges indices = true) {edge : Nat × Nat} (member : edge ∈ edges) :
    edge ∈ groups.flatten := by
  induction edges generalizing indices with
  | nil => simp at member
  | cons first tail ih =>
    cases indices with
    | nil => simp [checkEdgeCoverage] at checked
    | cons index rest =>
      simp only [checkEdgeCoverage, Bool.and_eq_true] at checked
      obtain ⟨found, covered⟩ := checked
      rcases List.mem_cons.mp member with rfl | later
      · exact edgeAt_member (of_decide_eq_true found)
      · exact ih covered later

end TruthHarness.Cyclotomic
