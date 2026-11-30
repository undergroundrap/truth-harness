namespace TruthHarness.Rup

theorem ClauseTable.baseRange_append {table : ClauseTable} {bits start : Nat} {left right : Formula}
    (first : table.baseRange bits start left = true)
    (second : table.baseRange bits (start + left.length) right = true) :
    table.baseRange bits start (left ++ right) = true := by
  induction left generalizing start with
  | nil => simpa using second
  | cons head rest ih =>
    simp only [List.cons_append, baseRange, Bool.and_eq_true] at first ⊢
    refine ⟨first.1, ih first.2 ?_⟩
    have index : start + 1 + rest.length = start + (head :: rest).length := by
      simp only [List.length_cons]
      omega
    rwa [index]


theorem ClauseTable.baseRange_append_at {table : ClauseTable} {bits start next : Nat} {left right : Formula}
    (first : table.baseRange bits start left = true) (same : start + left.length = next)
    (second : table.baseRange bits next right = true) :
    table.baseRange bits start (left ++ right) = true :=
  ClauseTable.baseRange_append first (same.symm ▸ second)

end TruthHarness.Rup
