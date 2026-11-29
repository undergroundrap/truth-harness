# Bottleneck branch bounds for fixed routing

Use this checker on the [fixed-pair DAG routing query](FIXED_ROUTING_BOUNDS.md) when one capacity-one arc limits the available routes. Each original feasible family belongs to exactly one branch. Either nobody uses the chosen arc, or one particular source's route uses it and every other route avoids it. Arc identity is the original arc index, including when two arcs have the same endpoints.

## Check the branch lower bounds

For each fixed source and target, propagate two costs in topological order. One state records paths that avoid the selected arc. The other records paths that have used it. Using the selected arc moves a path from the first state to the second. Every other positive-capacity arc preserves the state, and zero-capacity arcs are excluded. The graph is acyclic, so signed costs are valid and each path traverses an arc at most once.

In a branch, add each pair's shortest cost in its required state. Every original feasible family in that branch has at least that cost. The calculation retains the chosen capacity constraint and relaxes the interaction on other positive-capacity arcs. An unreachable required state makes that branch impossible. The minimum finite branch bound lower-bounds the original optimum. If all branches are impossible, the original query is infeasible. A finite branch bound can remain loose when other arcs also constrain joint feasibility.

The verifier computes these distances by topological dynamic programming. For `k` fixed pairs, `V` vertices and `E` arcs it uses `O(k(V+E))` graph operations and `O(k²)` additions for the branch totals. It compares the submitted table to the exact recomputation and derives every branch from the query. The runtime receipt records `proof_checker_backed: false`.

When either of two capacity-one arcs leaves a loose interval, the [two-bottleneck checker](TWO_BOTTLENECK_ROUTING_BOUNDS.md) conditions on both owners and retains the case where one route uses both arcs.

## Replay

```text
node tools/bottleneck-routing-bound.mjs lower <fixed-query.json> <bottleneck-certificate.json>
node tools/bottleneck-routing-bound.mjs replay <fixed-query.json> <bottleneck-certificate.json> <fixed-witness.json>
```

The `truth-harness.bottleneck-routing-certificate.v0` packet contains the original `query_sha256` from the fixed-routing plan, `arc_index` for the selected capacity-one arc, and `pair_costs` in source order. Each entry is `[avoid, through]`, using canonical signed decimal strings or `null` for an unreachable state. Each input is at most 64 KiB of UTF-8 without BOM, and one input can be `-` for stdin.

The `lower` receipt reports `lower-bound` or `infeasible`. In `branches`, a null `source` tags the unused-arc case, and a null `lower_bound` tags an impossible branch. The `replay` command also verifies the original fixed-route upper witness, including pair identity and every shared capacity. Equal bounds return `conclusion: "optimal"` and the original `objective`. A strict gap returns `bounded` with its interval. Exit `0` means replayed evidence, `1` means rejected or inapplicable evidence, and `2` means invalid input or I/O.

On Switchyard, assigning the chosen arc to source 1 gives the finite branch lower bound below. The recorded feasible fixed witness reaches the same cost. [Public evidence and Docker replay](../evidence/bottleneck-routing/README.md)

```truth-harness
expect: exact-computed
compute 5 + (-1) + 3
```
