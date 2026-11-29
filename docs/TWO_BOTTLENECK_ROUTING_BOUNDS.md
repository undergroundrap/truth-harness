# Two-bottleneck branch bounds for fixed routing

Use this checker on a directed acyclic [fixed-pair routing query](FIXED_ROUTING_BOUNDS.md) with two distinct capacity-one arcs. The single-arc and two-arc methods use the same feasible-witness checker. Arc identity is the original index, including for parallel arcs. [One-arc comparison](BOTTLENECK_ROUTING_BOUNDS.md)

## Preserve the joint path state

For each fixed source and destination, compute the minimum signed cost in four path states. In order, they use neither marked arc, A only, B only, or both. A topological pass propagates those states. Crossing A or B sets its corresponding bit, other positive-capacity arcs preserve the bits, and zero-capacity arcs are excluded.

An original feasible route family gives each arc either no owner or one source as its exclusive owner. The two owners can coincide. In that case the owning route must use the **both** state. Add the minimum path cost for each pair in the required state to lower-bound that branch. An unreachable required state makes the branch impossible. Every original feasible family belongs to one of these owner combinations, so the smallest finite branch total lower-bounds the original optimum. If every combination is impossible, the fixed query is infeasible.

With `k` fixed pairs, `V` vertices, and `E` arcs, the verifier performs `O(4k(V+E) + k²)` graph and branch operations using exact integer arithmetic. It visits the owner combinations and computes per-pair shortest paths by dynamic programming. The lower bound relaxes shared positive capacities on unmarked arcs. Replaying a feasible witness checks those capacities in the original graph, too. The runtime report has `proof_checker_backed: false`.

## Input and replay

The `truth-harness.two-bottleneck-routing-certificate.v0` packet contains:

- `query_sha256` from the original fixed-routing plan.
- `arc_indices` as a **two-element JSON array** `[A, B]` of the selected arc indices in order, for example `[2, 8]`.
- `pair_costs` in original source order. Each row contains four signed decimal strings or `null` for an unreachable path state, ordered as neither, A only, B only, both.

Each input is at most 64 KiB of UTF-8 without BOM. One input can be `-` for stdin.

```text
node tools/two-bottleneck-routing-bound.mjs lower <fixed-query.json> <two-arc-certificate.json>
node tools/two-bottleneck-routing-bound.mjs replay <fixed-query.json> <two-arc-certificate.json> <fixed-witness.json>
```

The receipt gives `owners` as `[null, ...source_vertices]`. In `branch_bounds`, rows choose A's owner and columns choose B's owner. Null entries are impossible branches. The `lower` command gives a lower bound or infeasibility. The `replay` command gives an exact `objective` only when a feasible original witness meets the lower bound. A strict interval remains `bounded`. Exit `0` means replayed evidence, `1` means rejected or inapplicable evidence, and `2` means invalid input or I/O.

On Double Gate, the minimum branch assigns A to source 0 and B to source 2. Source 1 takes its independent direct path. The feasible route costs below attain the lower bound. [Public comparison and agent replay](../evidence/interacting-bottlenecks/README.md)

```truth-harness
expect: exact-computed
compute 6 + 10 + 6
```
