# Weighted Shortest-Path Certificate

Truth Harness checks submitted shortest-path certificates for directed graphs
with nonnegative integer edge weights, including zero. The standalone Lean
pilot proves why the mathematical conditions suffice. The JavaScript tool
checks those conditions on an input; it does not solve the graph or invoke Lean.

## Conditions And Result

The [model](examples/lean-weighted-check/WeightedModel.lean) represents a
finite walk by its endpoint and exact natural-number cost. A label is either
a claimed minimum cost or `none`. A separate natural-number rank is used only
on the chosen predecessor edges.

1. The source's label is zero. Other vertices may also have zero cost.
2. For every edge `u -> v` of cost `w` from a labeled `u`, `v` must be labeled
   and `distance(v) <= distance(u) + w`.
3. Every labeled vertex other than the source has at least one incoming edge
   on which that inequality is tight and the predecessor has strictly lower
   rank. The other edges need not respect rank.

The [soundness statement](examples/lean-weighted-check/Challenge.lean) says
every finite label is attained by a walk and lower-bounds every walk to that
vertex, while `none` implies that no walk from the source exists. The
[solution](examples/lean-weighted-check/Solution.lean) constructs a witness
walk by induction on rank and proves the lower bound by induction on walks.
This is soundness, not a claim that a producer always finds a certificate.

The same replay checks two additional statements:

- Without rank, a detached two-vertex zero-cost cycle can satisfy the source,
  edge bound, and tight-predecessor requirements while falsely claiming that
  an unreachable vertex has cost zero.
- When that cycle is reachable by a zero-cost edge from the source, a ranked
  certificate establishes the correct zero labels. The unused return edge of
  the cycle is allowed to decrease rank in the forward direction.

## Check A Certificate

```sh
docker compose run --build --rm -T check node tools/weighted-path-certificate.mjs docs/examples/weighted-path-certificate-valid.json
```

With Node 22 and the repository dependencies installed, use
`node tools/weighted-path-certificate.mjs <request.json|->`. Use `-` for
stdin. The [example request](examples/weighted-path-certificate-valid.json)
contains reachable and detached zero-cost cycles and a cost above JavaScript's
safe integer range.

The input schema is `truth-harness.weighted-path-certificate.v0`:

- `vertex_count`: 1 to 4,096 vertices, numbered from zero. `source` is a
  vertex ID.
- `edges`: up to 8,192 triples `[from, to, weight]`. Parallel edges and loops
  are allowed. Every weight is a canonical nonnegative decimal string, at
  most 128 digits.
- `labels`: one `null` or `{ "distance": "...", "rank": 0 }` per vertex,
  in vertex order. A distance follows the weight format. A rank is a JSON
  integer in `0..4095`. The source rank need not be zero. A non-source
  vertex needs at least one *tight* predecessor at a smaller rank.

Input is UTF-8 without a BOM, at most 64 KiB. Numeric IDs and ranks must be
canonical integer literals. Duplicate JSON members and unknown fields are
rejected. Cost addition and comparison use `BigInt`, including intermediate
sums wider than the input digit limit.

Output uses `truth-harness.weighted-path-certificate-report.v0` with
`proof_checker_backed: false`:

| Status | Exit | Meaning |
| --- | ---: | --- |
| `accepted` | 0 | All three certificate conditions held. |
| `rejected` | 1 | A well-formed request fails `source_zero`, `edge_bound`, or `ranked_tight_predecessor` in that order. |
| `invalid` | 2 | Usage, size, encoding, I/O, or schema error; no certificate verdict. |

The report binds accepted and rejected requests by SHA-256 of the exact input
bytes. Edge failures identify the first offending edge in input order and
give its exact upper bound. Predecessor failures identify the first offending
vertex in label order. A rejection is about the submitted certificate, not
proof that its distance claim is false: a right distance with a bad rank can
still be rejected. The executable checker has not been formally verified.

## Independent Dijkstra Test

The [producer fixture](../fixtures/weighted-paths/produce_labels.py) is a
separate standard-library Python Dijkstra implementation. It breaks cost ties
by fewest hops, giving a rank that grows along the chosen tight path even
when its cost stays unchanged. The test passes its bytes unchanged to the
Node CLI. It also exercises all 2,187 three-vertex graph/source pairs where
each directed non-loop edge is absent, weight zero, or weight one, and checks
that 4,374 deliberate distance corruptions are rejected.

```sh
docker compose run --build --rm -T check npm test -- tools/weighted-path-certificate.test.js
```

This is differential test coverage, not formal verification of the producer
or a fallback solver installed in the checker.

## Offline Lean Replay

Use the checksum-pinned Lean 4.36.0 image from the
[independent-checker pilot](LEAN_PROOF_LANE.md#independent-checker-pilot) as
`truth-harness:lean-prefix-check`. If it is already built under a different
trusted local tag, pass `--build-arg LEAN_PILOT_BASE=<local-tag>` to the first
command below. This reuses the toolchain layers without downloading a second
Lean distribution or changing the frozen BFS benchmark inputs.
Use Docker BuildKit so this standalone target skips the combined automata
runner's unused development dependency stage.

```sh
docker build --platform linux/amd64 --network none -f tools/lean-weighted-check.Dockerfile -t truth-harness:lean-weighted-path-proof .
docker run --pull=never --rm --init --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 1g --memory-swap 1g --tmpfs /tmp:rw,nosuid,nodev,size=128m truth-harness:lean-weighted-path-proof --self-test
```

Lean's comparator matches all three statements against the reference file
and requires both Lean and NanoDa. Only `propext` is permitted. The two
`--self-test` controls require rejection of a same-name wrong statement and
an unfinished proof. The standalone JSON receipt binds the model, reference,
solution, Lake project and comparator configuration hashes, and the control
candidate/configuration hashes when run. It does not attest to the Docker
flags: use the non-root, read-only, network-disabled launch with no host mounts.
Only the bundled sources can be run; the comparator's inner sandbox is off.

This result does not verify a parser, producer, executable checker, or
finite-precision arithmetic. Negative and fractional weights are excluded.
The receipt cannot close the general workspace proof gate.
