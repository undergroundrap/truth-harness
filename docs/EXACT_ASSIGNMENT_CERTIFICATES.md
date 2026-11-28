# Exact assignment certificates

A solver may propose an assignment, but the checker requires independent
optimality evidence. The supported model is a square one-to-one assignment
with signed integer costs and optional forbidden pairs. The checker
validates optimality, infeasibility, or minimum-repair evidence; it does
not search for it.

## Check an instance

```sh
node tools/assignment-certificate.mjs fixtures/assignments/fixture_problem.json fixtures/assignments/fixture_certificate.json
```

- Problem `truth-harness.assignment-problem.v0`: `size` (1 to 64) and
  unique `edges` of the form `[row, column, "cost"]`. A missing pair is
  forbidden. Indices are zero-based.
- Certificate `truth-harness.assignment-certificate.v0`: `columns` gives
  the assigned column for each row. `row_potentials` and
  `column_potentials` each have `size` entries. Every cost and potential
  is a canonical signed decimal string with at most 128 digits. No floats
  or implicit missing-edge cost. Intermediate sums use exact integers.
- Each file is bounded to 64 KiB of UTF-8 without BOM; at most one may be
  replaced by `-` for stdin.

A feasible assignment uses each row and column once and selects only
allowed pairs. For every allowed pair `(i,j)`, the checker requires
`u[i] + v[j] <= cost(i,j)`. Summing over any feasible assignment gives
the same lower bound `sum(u) + sum(v)` because the rows and columns are
permuted. The submitted assignment must attain that bound, which is
equivalent to equality on each selected pair. A rejected certificate
does not in general refute the assignment's optimality.

Exit 0 means accepted, 1 rejected, 2 invalid input or I/O. The report
binds both input hashes on acceptance or a failed mathematical condition.
The runtime receipt has `proof_checker_backed: false`: the implementation
and problem translation are not themselves kernel-verified.

## Check infeasibility

```sh
node tools/assignment-certificate.mjs fixtures/assignments/hall_problem.json fixtures/assignments/hall_certificate.json
```

An infeasibility certificate uses `truth-harness.assignment-infeasibility-certificate.v0`
and contains only its schema version and `rows`, a nonempty list of distinct
zero-based row indices. The checker computes every column reachable by an
allowed edge from those rows, regardless of cost. A caller cannot provide a
partial neighborhood. If fewer columns are available than selected rows,
no one-to-one assignment can exist. The example selects three rows whose
only eligible columns are 0 and 1.

The receipt reports `conclusion: "infeasible"` only on acceptance. Its
`witness` contains sorted `rows`, sorted `neighbor_columns`, and the positive
`deficiency`. Rejection means the witness failed, not that the problem is
feasible. The input hashes, trust boundary, and exit codes are as above.

## Check a minimum repair

```sh
node tools/assignment-certificate.mjs fixtures/assignments/hall_problem.json fixtures/assignments/repair_certificate.json
```

Here a repair adds previously forbidden pairs. Any missing pair may be
added at unit penalty; edge prices in the original problem do not affect
this objective. The repair certificate `truth-harness.assignment-repair-certificate.v0`
combines `columns`, a permutation giving the proposed assignment, and
`rows`, a list of distinct row indices in the original problem.

The checker derives the upper bound by listing exactly the chosen pairs
that were missing. Adding those pairs makes the permutation feasible.
For the lower bound it recomputes the original eligible column union of
the selected rows. At most that many of the selected rows can use an
originally allowed pair in any one-to-one assignment. Any excess must
use new pairs, one per row. The two counts must match.

An accepted receipt reports `conclusion: "minimum_repair"`,
`minimum_added_edges`, `lower_bound_added_edges`, the permutation
`columns`, the derived `added_edges` as `[row, column]` pairs, and the
original neighborhood `witness`. In the example, adding `[2, 2]` suffices,
and three rows sharing two original options show that zero additions
cannot suffice. An empty `rows` list supplies a zero bound and is enough
when the proposed permutation already works. A rejected certificate does
not establish that its repair is nonoptimal. There is no kernel-backed
repair receipt, solver, restricted-addition policy, or weighted repair
objective in this lane.

## Check a weighted, restricted repair

```sh
node tools/assignment-certificate.mjs fixtures/assignments/weighted_repair_problem.json fixtures/assignments/weighted_repair_certificate.json
node tools/assignment-certificate.mjs fixtures/assignments/restricted_repair_problem.json fixtures/assignments/restricted_repair_certificate.json
```

In the separately versioned `truth-harness.assignment-weighted-repair-problem.v0`
model, `existing_edges` are zero-based `[row, column]` pairs that cost
nothing to keep. `allowed_additions` are `[row, column, "price"]` triples
with canonical nonnegative integer strings of at most 128 digits.
A pair may appear only once across both lists. A pair in neither list
cannot be added. The same size and file limits apply.

- A `truth-harness.assignment-weighted-repair-certificate.v0` uses the
  same permutation and signed potentials as the minimum-cost certificate.
  This version allows up to 130 digits per potential: a chain of tight
  pairs can require potentials wider than any individual 128-digit price.
  The checker verifies them on every existing or permitted pair with the
  appropriate price. The chosen pairs that are not already present are
  exactly the links purchased. The receipt concludes
  `minimum_cost_repair` and reports the chosen `columns`, priced
  `added_edges`, exact `objective`, and exact `lower_bound`.
- A `truth-harness.assignment-restricted-repair-infeasibility-certificate.v0`
  contains nonempty `rows` only, aside from its version. The checker
  recomputes the complete neighborhood in the graph with every permitted
  addition included, even if an addition costs a great deal. If the
  neighborhood is too small, the receipt concludes `no_permitted_repair`.

The first fixture demonstrates that two purchased links can cost less than
one. The second demonstrates that unrestricted repair may exist even if
restricted repair does not. The unit-count and original-graph certificate
versions are not accepted on this model. There is no search, budgeted
impossibility check, or kernel verification of the translation or instance.

## Replay the general theorem

With the locally reviewed Lean 4.36.0 / NanoDa pilot base available, build
the existing fixed-fixture image with Docker BuildKit:

```sh
docker build --platform linux/amd64 --network none -f tools/lean-weighted-check.Dockerfile -t truth-harness:exact-assignment-proof .
docker run --pull=never --rm --init --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 1g --memory-swap 1g --tmpfs /tmp:rw,nosuid,nodev,size=128m truth-harness:exact-assignment-proof --assignment --self-test
```

If the reviewed local base is tagged differently, use
`--build-arg LEAN_PILOT_BASE=<local-tag>`. The [fixed statements](examples/lean-assignment-check/Challenge.lean)
verify the lower bound and tight-assignment optimality for finite assignments,
including sparse graphs and negative costs. Both kernels must accept them
and reject the wrong-statement and unfinished-proof controls. The theorem
receipt is separate from the instance receipt and not general workspace
proof admission.

Use `--assignment-infeasibility --self-test` in place of `--assignment --self-test`
to replay the [Hall-witness soundness theorem](examples/lean-assignment-infeasibility-check/Challenge.lean)
in the same image. It rules out a feasible assignment if a set of distinct
rows has too few eligible columns. It does not prove that a submitted graph
has such a set, implement search, or certify the JavaScript checker.
