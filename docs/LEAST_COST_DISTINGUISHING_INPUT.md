# Least-cost distinguishing inputs

Two deterministic machines disagree on an input when exactly one accepts it.
If symbols carry different costs, the shortest distinguishing input need not be
the cheapest. In the [worked case](../fixtures/weighted-paths/distinguishing-input.json),
`a` is a shortest witness and costs `9007199254740993`. The least-cost witness
is `bbb`, at cost 6. The empty word does not distinguish these machines.

## Checked reduction

The model uses total deterministic transitions and natural-number fees that
may depend on the current pair of states and the next symbol. Each edge
represents a real symbol transition at precisely its fee. The
[Lean challenge](examples/lean-automata-cost-check/Challenge.lean) fixes three
statements:

- `word_walk_cost_iff`: a finite product-graph walk exists at a given endpoint
  and cost exactly when there is an input word with that endpoint and cost.
  The endpoint on the word side is computed by running the machines separately.
- `least_cost_distinguishing_word`: if the existing weighted-path certificate
  conditions hold, the least finite label on an acceptance-mismatch pair is
  achievable by a distinguishing word, and no distinguishing word costs less.
- `no_distinguishing_word_of_unreachable_mismatches`: if the certificate labels
  every mismatching pair unreachable, no input distinguishes the machines.

These results include the empty word and zero-cost transitions. They do not
cover nondeterministic/partial transitions, epsilon moves, negative fees, or
suboptimality caused by integer overflow in an implementation. They do not
formally verify the JSON encoder, Dijkstra producer, or runtime checker.

## Instance Applicability

Use the local checker to verify that the supplied automata and certificate meet
the reduction's hypotheses. The [decoder fixture](../fixtures/weighted-paths/chunked-newline-model.json)
models whether the old and fixed newline decoders emit at least two LF
characters. It is based on a [published aiogzip fix](https://github.com/geoff-davis/aiogzip/commit/ef24dbd0ef62da9794709d9b996d7f32c0469330);
its costs are benchmark choices, not library measurements.

```sh
node tools/automata-cost-applicability.mjs model.json certificate.json
```

Both files are bounded to 64 KiB of UTF-8 with no BOM. One input can be `-`
(stdin). Without a certificate, the checker reports the model assumptions
it could check, then returns `incomplete` if the model is supported.

- `model.json` uses `truth-harness.automata-cost-instance.v0`. The ordered
  alphabet has distinct nonempty token IDs (ASCII letters, digits, underscore,
  period or hyphen). Each machine supplies a `start` state, an `accepting`
  list, and a total `transitions` table indexed by state and then symbol.
  State IDs are zero-based. Each step consumes one symbol and has exactly one
  next state. A word distinguishes only when exactly one machine accepts at
  its end.
- Each symbol has a canonical decimal-string fee in `fees`; optional
  `fee_overrides` are rows `[left, right, symbol, "fee"]`, referring to the
  pair **before** the step. Zero is allowed; negative and fractional fees are
  not. A claim is either `{"kind":"least_cost","word":[...],"cost":"..."}`
  or `{"kind":"no_distinguishing_word"}`.
- `certificate.json` uses the existing [weighted certificate format](WEIGHTED_PATH_CERTIFICATE.md).
  Number pair `(l,r)` as `l * right_state_count + r`. Supply exactly one
  edge per pair and symbol, ordered by left state, right state, then symbol,
  including duplicate edges. Limits are 4,096 product pairs and 8,192 edges.

Exit 0 means all obligations passed. Exit 1 means the model was declined,
evidence is missing, or a certificate or claim was rejected. Exit 2 means
unreadable or invalid input. The JSON distinguishes these cases and identifies
the failed obligation without marking later obligations as checked. It binds
both input hashes when both are parsed, compares the ordered edges and fees,
rechecks the distance certificate, and validates the claimed word or absence.
`proof_checker_backed` is always false: this adapter checks the supplied model
and refers to the matching theorem, but does not replay Lean, certify the
upstream decoder, or admit a proof into the workspace.

## Model-First Handoff

When the answer is not known, start with a
[`truth-harness.automata-cost-query.v0` document](../fixtures/weighted-paths/automata-handoff-query.json).
It uses the same machine, alphabet, and fee fields as the instance format,
including fees that depend on the pair of states before a transition.
It excludes the `claim` field. Use the development image for these commands:

```sh
node tools/automata-cost-handoff.mjs plan fixtures/weighted-paths/automata-handoff-query.json
node tools/automata-cost-handoff.mjs replay fixtures/weighted-paths/automata-handoff-query.json fixtures/weighted-paths/automata-handoff-submission.json
```

A `ready` plan gives the ordered product `graph`, its acceptance-mismatch
vertices, and the three steps: build the graph, check weighted labels,
then check the original claim. It does not run a path solver or assert an
answer. A graph too large even for the smallest certificate envelope is
declined; the final certificate must also fit the 64 KiB input limit.
Nondeterministic or partial transitions and negative fees still decline.

Pass just the planned `graph` to an independent nonnegative shortest-path
producer. Return the computed `labels` and proposed original `claim` in a
[`truth-harness.automata-cost-handoff-submission.v0` document](../fixtures/weighted-paths/automata-handoff-submission.json),
with the plan's `query_sha256` and `graph_sha256`. The claim may be
`least_cost` with a word and exact total price, or
`no_distinguishing_word`. The submitter cannot supply a replacement graph,
machine, command, or trust label.

Replay rebuilds the graph from the original query bytes, checks both
bindings, and actually runs the existing weighted certificate and
original-model checks. The example verifies `r,r,t` at total cost 9.
Keep the exact query and submission together: they are sufficient to
recompute the graph and replay. The result records both input hashes,
the graph digest, the reconstructed model and certificate digests, and
the nested checks. Bytes with different whitespace have a different
original query hash, even when their graph is identical.

Exit 0 means a plan is ready or the handoff was replayed, 1 means declined
or rejected, and 2 means invalid input or I/O. At most one input can be
stdin (`-`). Neither the plan nor the instance replay is a kernel proof.
These steps cover one checked reduction, not the composition of arbitrary
results across engines.

### Recover a word from labels

An independent producer does not have to guess the original word. With a
[`truth-harness.automata-cost-handoff-labels.v0` packet](../fixtures/weighted-paths/automata-handoff-labels.json),
send only the bound query and graph hashes and the proposed `labels`;
do not send a `claim` or replacement graph.

```sh
node tools/automata-cost-handoff.mjs recover fixtures/weighted-paths/automata-handoff-query.json fixtures/weighted-paths/automata-handoff-labels.json
```

Recovery checks the weighted certificate first. It selects the reachable
mismatch vertex with the lowest exact distance, breaking ties by vertex
index. It follows the first ranked tight predecessor for each vertex in
the ordered product graph, then translates those exact edges into symbols.
Strictly decreasing ranks prevent zero-cost cycles from trapping the
backward walk. The word is empty if the selected vertex is the starting
pair. A different mismatch at cost zero can win the vertex-index tie-break.
If no mismatch is reachable, the claim is `no_distinguishing_word`.

The result is `recovered` (exit 0) only after the existing original-machine
replay accepts the constructed claim. The report includes the original
labels hash, selected vertex, product edge indices, and the exact
`submission_json` string for ordinary `replay`. Unsupported, invalid,
rejected, or unreplayable evidence does not return a successful recovery.
This is witness extraction from supplied, checked distances, not a path
solver, automatic route selection, or kernel-backed proof.

## One-Command Offline Replay

With the reviewed local Lean pilot image (below) and a local Truth Harness
development image named `truth-harness:dev`, build the combined image once
using Docker BuildKit:

```sh
docker build --platform linux/amd64 --network none -f tools/lean-weighted-check.Dockerfile --target automata-replay -t truth-harness:automata-cost-replay .
```

Use `--build-arg LEAN_PILOT_BASE=<local-tag>` or
`--build-arg DEPENDENCY_BASE=<local-tag>` if those images have different
local names. The combined image copies the current checkout's fixed proof
sources and checker; it does not fetch proof dependencies. If a development
base is missing, build the standard Dockerfile's `dev` target first, which may
need network access to provision dependencies. The replay itself does not.

From the repository root, run the checked-in model and its
[certificate](../fixtures/weighted-paths/chunked-newline-certificate.json):

```sh
node tools/automata-cost-replay.mjs fixtures/weighted-paths/chunked-newline-model.json fixtures/weighted-paths/chunked-newline-certificate.json
```

Replace these paths to use your own model and certificate. One input can be
`-` for stdin. The launcher streams the exact validated UTF-8 bytes into a
non-root, read-only Docker container with no network, pulls, or host mounts.
It does not accept a saved receipt as a substitute for either input or run
caller-supplied Lean code. A local Docker Unix socket or Windows named pipe
is required. TCP and SSH daemon endpoints are refused before any input is
sent.

- `instance` records applicability, the exact model and certificate hashes,
  and the checked result for that model. `theorem_replay` stays `not_run`
  unless the instance passes.
- A passing instance triggers the fixed Lean/NanoDa comparator with both
  rejection controls. On success, `theorem_replay` contains that freshly
  emitted theorem receipt, the matching theorem name, and the hash of the
  exact comparator runner stdout. This binds evidence for replay; it is
  not a signature or an attestation of the Docker host.
- The fixed runner's deterministic stdout must match the reviewed
  [golden receipt](../fixtures/weighted-paths/automata-cost-theorem-receipt-golden.json)
  hash. The golden file is a test fixture, not an input to replay. A proof
  or runner upgrade must freshly replay and update this pin under review.
- Exit 0 (`replayed`) requires both checks. Exit 1 means the instance was
  declined or rejected (or evidence is incomplete). Exit 2 means invalid
  input, a tool failure, or failed theorem replay. Failed theorem replay
  preserves an accepted instance report but marks the combined result
  `unverified`. If the launcher loses the worker's result, it reports
  theorem replay as `unknown`, not as skipped.

Only the nested theorem receipt carries kernel proof status. Neither the
model binding nor the combined result is a proof of the upstream program,
the runtime checker, or admission to a general workspace proof gate.

## Replay

From the repository root, with the local Lean 4.36.0/NanoDa
`truth-harness:lean-prefix-check` base image available, use BuildKit so the
standalone target skips the combined runner's unused dependency stage:

```bash
docker build --network none -f tools/lean-weighted-check.Dockerfile -t truth-harness:lean-automata-cost-proof .
docker run --pull=never --rm --init --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 1g --memory-swap 1g --tmpfs /tmp:rw,nosuid,nodev,size=128m truth-harness:lean-automata-cost-proof --automata-cost --self-test
```

The receipt binds the statements, solution, model, reused proof, and comparator
configuration. The self-test also requires rejection of wrong theorem statements
and unfinished proofs. This is a standalone proof receipt, not workspace proof
admission.

The [fixture replay](../tools/automata-cost.test.js) uses the independent Python
Dijkstra producer and submits its unmodified bytes to the runtime certificate
checker. It binds the result to the exact generated graph, runs each witness
directly through both machines, and exhausts all words of cost at most 6 in
this strictly positive-fee fixture. It also tests an equivalent pair and an
initial mismatch with the empty word. These are concrete checks, separate
from the kernel-checked general statements.
