namespace SortingClosure

open TruthHarness.Sorting TruthHarness.Sorting.Compact

def initial (n : Nat) : Nat := 2 ^ (2 ^ n) - 1

def represented (n mask : Nat) : List Nat :=
  (List.range (2 ^ n)).filter mask.testBit

def maskOf : List Nat → Nat
  | [] => 0
  | code :: tail => (2 ^ code) ||| maskOf tail

theorem testBit_maskOf (codes : List Nat) (code : Nat) :
    (maskOf codes).testBit code = true ↔ code ∈ codes := by
  induction codes with
  | nil => simp [maskOf]
  | cons first rest ih =>
    simp only [maskOf, Nat.testBit_or, Bool.or_eq_true, Nat.testBit_two_pow,
      decide_eq_true_eq, ih, List.mem_cons]
    exact or_congr eq_comm Iff.rfl

def nextMask {n : Nat} (mask : Nat) (cmp : Comparator n) : Nat :=
  maskOf ((represented n mask).map (applyWord cmp))

theorem nextMask_image {n : Nat} (mask code : Nat) (cmp : Comparator n) :
    (nextMask mask cmp).testBit code = true ↔
      ∃ input, input < 2 ^ n ∧ mask.testBit input = true ∧ applyWord cmp input = code := by
  rw [nextMask, testBit_maskOf, List.mem_map]
  simp only [represented, List.mem_filter, List.mem_range, and_assoc]

def goal (n mask : Nat) : Bool :=
  (represented n mask).all (passingWord n)

theorem walk_outputs {n : Nat} (net : Network n) (mask code : Nat)
    (present : code ∈ represented n (walk nextMask mask net)) :
    ∃ input ∈ represented n mask, runWords net input = code := by
  induction net generalizing mask with
  | nil => exact ⟨code, present, rfl⟩
  | cons cmp rest ih =>
    change code ∈ represented n (walk nextMask (nextMask mask cmp) rest) at present
    obtain ⟨after, hm, hr⟩ := ih (nextMask mask cmp) present
    have hit := (List.mem_filter.mp hm).2
    obtain ⟨input, hi, hf⟩ := List.mem_map.mp ((testBit_maskOf _ _).mp hit)
    exact ⟨input, hi, by simpa [runWords, hf] using hr⟩

theorem sorts_implies_goal {n : Nat} (net : Network n) (mask : Nat) (sorted : Sorts Nat.le net) :
    goal n (walk nextMask mask net) = true := by
  rw [goal, List.all_eq_true]
  intro code present
  obtain ⟨input, _, eq⟩ := walk_outputs net mask code present
  apply passingWord_of_sorted
  rw [← eq, runWords_correct]
  exact sorts_nat_sorts_bits sorted _

def comparators (n : Nat) : List (Comparator n) := (actions n).filterMap id

theorem mem_comparators {n : Nat} (cmp : Comparator n) : cmp ∈ comparators n :=
  List.mem_filterMap.mpr ⟨some cmp, action_mem (some cmp), rfl⟩

/-- Lower-bound search on the saved array. Sortedness only affects whether a
    lookup can succeed. Every reported hit is an actual array member. -/
def findMask (layer : Array Nat) (needle : Nat) : Nat → Nat → Nat → Bool
  | 0, _, _ => false
  | fuel + 1, lo, hi =>
    if lo < hi then
      let mid := (lo + hi) / 2
      match layer[mid]? with
      | none => false
      | some value =>
        if needle = value then true
        else if needle < value then findMask layer needle fuel lo mid
        else findMask layer needle fuel (mid + 1) hi
    else false

theorem findMask_sound (layer : Array Nat) (needle fuel lo hi : Nat)
    (found : findMask layer needle fuel lo hi = true) : needle ∈ layer := by
  induction fuel generalizing lo hi with
  | zero => simp [findMask] at found
  | succ fuel ih =>
    rw [findMask] at found
    split at found
    · dsimp only at found
      split at found
      · contradiction
      · rename_i value atMid
        split at found
        · rename_i eq
          subst needle
          exact Array.mem_of_getElem? atMid
        · split at found <;> exact ih _ _ found
    · contradiction

def covers (n : Nat) (now : List Nat) (next : Array Nat) : Bool :=
  now.all (fun mask => (comparators n).all (fun cmp =>
    findMask next (nextMask mask cmp) (Nat.log2 next.size + 1) 0 next.size))

theorem covers_append (n : Nat) (a b : List Nat) (next : Array Nat) :
    covers n (a ++ b) next = (covers n a next && covers n b next) := by
  simp [covers, List.all_append]

theorem covers_sound {n : Nat} {now next : List Nat} (ok : covers n now next.toArray = true)
    {s : Nat} (hs : s ∈ now) (cmp : Comparator n) :
    nextMask s cmp ∈ next := by
  have found := List.all_eq_true.mp (List.all_eq_true.mp ok s hs) cmp (mem_comparators cmp)
  simpa using findMask_sound next.toArray (nextMask s cmp) _ _ _ found

def safeLayer (n : Nat) (layer : List Nat) : Bool :=
  layer.all (fun mask => !goal n mask)

theorem safeLayer_append (n : Nat) (a b : List Nat) :
    safeLayer n (a ++ b) = (safeLayer n a && safeLayer n b) := by
  simp [safeLayer, List.all_append]

theorem safeLayer_sound {n : Nat} {layer : List Nat} (ok : safeLayer n layer = true)
    {s : Nat} (hs : s ∈ layer) : ¬ goal n s = true := by
  have h := List.all_eq_true.mp ok s hs
  simpa using h

/-- Four-wire masks store two bytes, least significant first.
    The replay pins exact lengths before slicing. -/
def decodeTwo : List Nat → List Nat
  | low :: high :: rest => (low + 256 * high) :: decodeTwo rest
  | _ => []

theorem lower_bound {n budget : Nat} (layers : Nat → List Nat)
    (seed : initial n ∈ layers 0)
    (closed : ∀ d < budget, ∀ s ∈ layers d, ∀ cmp : Comparator n,
      nextMask s cmp ∈ layers (d + 1))
    (safe : ∀ d ≤ budget, ∀ s ∈ layers d, ¬ goal n s = true) :
    ∀ net : Network n, net.length ≤ budget → ¬ Sorts Nat.le net := by
  intro net bound sorts
  exact excludes nextMask (fun _ => True) (fun d s => s ∈ layers d)
    (fun mask => goal n mask = true) budget (initial n) seed
    (fun d hd s cmp hs _ => closed d hd s hs cmp) safe net (fun _ _ => True.intro) bound
    (sorts_implies_goal net (initial n) sorts)

end SortingClosure
