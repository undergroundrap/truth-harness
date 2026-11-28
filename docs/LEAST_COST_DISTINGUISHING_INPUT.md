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
