# Exact minimum-cost assignment certificates

A solver may propose an assignment, but the checker requires independent
optimality evidence. The supported model is a square one-to-one assignment
with signed integer costs and optional forbidden pairs. It does not solve
the instance or certify infeasibility.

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
