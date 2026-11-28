# Weighted Shortest-Path Certificate

This fixed Lean pilot checks a theorem for directed graphs with nonnegative
integer edge weights, including zero. It is not a weighted shortest-path
program or a new runtime certificate checker.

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

## Offline Replay

Use the checksum-pinned Lean 4.36.0 image from the
[independent-checker pilot](LEAN_PROOF_LANE.md#independent-checker-pilot) as
`truth-harness:lean-prefix-check`. If it is already built under a different
trusted local tag, pass `--build-arg LEAN_PILOT_BASE=<local-tag>` to the first
command below. This reuses the toolchain layers without downloading a second
Lean distribution or changing the frozen BFS benchmark inputs.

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
