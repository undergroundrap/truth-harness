# Exact assignment certificates

A solver may propose an assignment, but the checker requires independent
optimality evidence. The supported model is a square one-to-one assignment
with signed integer costs and optional forbidden pairs. The checker
validates optimality or infeasibility evidence; it does not search for it.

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

## Replay a weighted path handoff

If pair costs are independently achievable shortest-path costs on one
nonnegative directed graph, use the [query](../fixtures/assignments/weighted-handoff-query.json)
and [submission](../fixtures/assignments/weighted-handoff-submission.json)
formats to bind those costs to the exact assignment being checked:

```sh
node tools/weighted-assignment-handoff.mjs plan fixtures/assignments/weighted-handoff-query.json
node tools/weighted-assignment-handoff.mjs replay fixtures/assignments/weighted-handoff-query.json fixtures/assignments/weighted-handoff-submission.json
```

- Query `truth-harness.weighted-assignment-handoff-query.v0`: a `graph` with
  `vertex_count` and `edges` in weighted-certificate format, plus ordered
  `source_vertices` (rows) and `target_vertices` (columns). Both axes have
  the same length, from 1 to 64, and no repeats within either axis.
- Submission `truth-harness.weighted-assignment-handoff-submission.v0`: the
  `query_sha256` from `plan` and the original JSON texts in
  `distance_requests_json`, `problem_json`, and `certificate_json`. The
  first field is an array with exactly one request per declared source.

Replay checks each distance certificate, requiring the same directed edge
multiset (including weights and multiplicities) and distinct source coverage.
If a target is unreachable its pair is forbidden. A distance of zero remains
an allowed cost. Edges and request order may vary; the query's ordered axes
determine the row and column meaning. Only after matching the full derived
cost table does replay run the existing checker on the original submitted
assignment problem and certificate bytes. The receipt includes the derived
table, its hash, and the original distance and assignment receipts. An
optimality or Hall certificate can then close this bounded instance.

`ready` and `replayed` exit 0, rejected evidence exits 1, and invalid input
exits 2. Each outer packet is limited to 64 KiB of UTF-8 without BOM
(the submission limit includes the nested texts). At most one CLI input may
be stdin (`-`). The tool checks supplied evidence; it does not generate
distances or a matching. Costs must be independent across pairs. Shared
capacity, congestion, interacting routes, and arbitrary mathematical claims
are outside this reduction. Runtime receipts remain
`proof_checker_backed: false`.

### Compact V1 submission

For larger graphs, keep one graph in the same V0 query and use a
[graph-once submission](../fixtures/assignments/weighted-handoff-submission-v1.json).

```sh
node tools/weighted-assignment-handoff.mjs replay fixtures/assignments/weighted-handoff-query.json fixtures/assignments/weighted-handoff-submission-v1.json
```

Use schema `truth-harness.weighted-assignment-handoff-submission.v1` with
`query_sha256`, `problem_json`, and `certificate_json` as before. Replace
`distance_requests_json` with `distance_labels_json`, one original JSON
string per source. Each inner packet has schema
`truth-harness.weighted-assignment-handoff-labels.v1`, `query_sha256`,
`graph_sha256` (both from `plan`), `source`, and `labels`. Each label remains
`null` or a weighted-path `{distance, rank}` object. Do not include edges,
graph replacements, or both formats in a packet.

Replay checks each binding and raw label shape before reconstructing a
bounded V0 weighted request from the validated query graph. The unchanged
weighted checker still validates the source, labels, and ranked predecessors.
V1 reports use `truth-harness.weighted-assignment-handoff-report.v1` after
the submission envelope is accepted. On success, `distance_inputs` records
each source's exact `labels_sha256` and the generated `request_sha256`. The
nested weighted receipts describe those generated requests, not the raw
label packets. The nested assignment receipt still binds the exact
submitted problem and certificate bytes.

The 64 KiB cap applies to each outer packet and to every reconstructed
checker request. V1 removes repeated edges from the submission; it does not
raise the cap or trust labels without replay. `plan` and V0 submissions keep
their existing report and exit behavior.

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
