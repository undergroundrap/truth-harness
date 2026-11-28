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

## Replay

From the repository root, with the local Lean 4.36.0/NanoDa
`truth-harness:lean-prefix-check` base image available:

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
