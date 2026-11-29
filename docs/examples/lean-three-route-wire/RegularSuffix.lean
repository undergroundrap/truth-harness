def rwFutureVertex (frontier : Nat) (occupied : List Nat) (vertex : Nat) : Bool :=
  decide (frontier < vertex) && !occupied.contains vertex

def rwFutureFees (fees : List (Nat × Int)) (frontier : Nat) (occupied : List Nat) : List (Nat × Int) :=
  fees.filter fun entry => rwFutureVertex frontier occupied entry.1

private theorem rw_price_agrees_on_kept_vertex (allowed : Nat → Bool) (fees : List (Nat × Int))
    (vertex : Nat) (kept : allowed vertex = true) :
    mwPrice (fees.filter fun entry => allowed entry.1) vertex = mwPrice fees vertex := by
  induction fees with
  | nil => rfl
  | cons entry rest prior =>
    obtain ⟨site, amount⟩ := entry
    by_cases included : allowed site = true
    · simp [included, mwPrice, prior]
    · have other : vertex ≠ site := by
        intro same
        subst site
        exact included kept
      simp [included, mwPrice, mwOnePrice, other, prior]

theorem rw_frontier_cutoff_sound (fees : List (Nat × Int)) (frontier : Nat) (occupied : List Nat)
    (arrivals : List Nat) (priorCost remainingCost pricedLower cutoff : Int)
    (nonnegative : ∀ entry, entry ∈ fees → 0 ≤ entry.2) (distinct : arrivals.Nodup)
    (future : ∀ vertex, vertex ∈ arrivals → rwFutureVertex frontier occupied vertex = true)
    (admissible : pricedLower ≤ remainingCost + (arrivals.map (mwPrice fees)).sum)
    (prunable : cutoff < priorCost + pricedLower - ((rwFutureFees fees frontier occupied).map Prod.snd).sum) :
    cutoff < priorCost + remainingCost := by
  let remaining := rwFutureFees fees frontier occupied
  have feeValid : ∀ entry, entry ∈ remaining → 0 ≤ entry.2 := by
    intro entry present
    exact nonnegative entry (List.mem_filter.mp present).1
  have charges : arrivals.map (mwPrice remaining) = arrivals.map (mwPrice fees) := by
    apply List.map_congr_left
    intro vertex present
    exact rw_price_agrees_on_kept_vertex (rwFutureVertex frontier occupied) fees vertex (future vertex present)
  have paid := mw_prices_once remaining arrivals feeValid distinct
  rw [charges] at paid
  change cutoff < priorCost + pricedLower - (remaining.map Prod.snd).sum at prunable
  omega
