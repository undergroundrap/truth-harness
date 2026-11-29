namespace TruthHarness.Sorting.Trace

open TruthHarness.Rup

def Gate.map {α β : Type} (f : α → β) : Gate α → Gate β
  | .copy x => .copy (f x)
  | .both x y => .both (f x) (f y)
  | .either x y => .either (f x) (f y)

theorem Gate.eval_map {α β : Type} (f : α → β) (v : β → Bool) (g : Gate α) :
    (g.map f).eval v = g.eval (fun x => v (f x)) := by
  cases g <;> rfl

def Gate.eqClauses (out : Nat) : Gate Nat → Formula
  | .copy x => [[(x, false), (out, true)], [(x, true), (out, false)]]
  | .both x y => [[(x, false), (y, false), (out, true)],
      [(x, true), (out, false)], [(y, true), (out, false)]]
  | .either x y => [[(x, true), (y, true), (out, false)],
      [(x, false), (out, true)], [(y, false), (out, true)]]

theorem Gate.eqClauses_hold (value : Nat → Bool) (out : Nat) (g : Gate Nat)
    (h : value out = g.eval value) : Formula.Holds value (g.eqClauses out) := by
  cases g with
  | copy x =>
    cases hx : value x <;>
      simp [Formula.Holds, Clause.Holds, Lit.Holds, Gate.eqClauses, exists_or, Gate.eval, h, hx]
  | both x y =>
    cases hx : value x <;> cases hy : value y <;>
      simp [Formula.Holds, Clause.Holds, Lit.Holds, Gate.eqClauses, exists_or, Gate.eval, h, hx, hy]
  | either x y =>
    cases hx : value x <;> cases hy : value y <;>
      simp [Formula.Holds, Clause.Holds, Lit.Holds, Gate.eqClauses, exists_or, Gate.eval, h, hx, hy]

def guarded (selector : Nat) (clauses : Formula) : Formula :=
  clauses.map (fun clause => (selector, false) :: clause)

theorem guarded_holds {value : Nat → Bool} {selector : Nat} {clauses : Formula}
    (h : value selector = true → Formula.Holds value clauses) :
    Formula.Holds value (guarded selector clauses) := by
  intro clause hc
  obtain ⟨body, hm, rfl⟩ := List.mem_map.mp hc
  cases hs : value selector with
  | false => exact ⟨(selector, false), List.mem_cons_self .., hs⟩
  | true =>
    obtain ⟨v, hv, he⟩ := h hs body hm
    exact ⟨v, List.mem_cons_of_mem _ hv, he⟩

end TruthHarness.Sorting.Trace
