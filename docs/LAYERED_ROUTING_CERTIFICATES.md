# Exact layered routing certificates

Use this checker for a family of vertex-disjoint routes between fixed terminal pairs on a layered graph. Each arc goes from one layer to the next, and every route starts in the first layer and ends in the last. Vertices in different layers are distinct, even when they have the same local index. Each endpoint array is ordered by pair, and arc costs are signed integers.

The state at a layer is the ordered tuple of positions reached by the routes. A certificate gives the exact cheapest prefix cost for every reachable state in each layer. Two prefixes ending at the same tuple have the same available future transitions, so only the cheaper prefix matters. This is a layered version of the positional dynamic programming used for directed disjoint paths. [Cao, Qi, and Wang, introduction](https://arxiv.org/html/2611.02154v1#S1)

## Input and output

```text
node tools/layered-routing-certificate.mjs <query.json> <certificate.json>
```

- A `truth-harness.layered-routing-query.v0` query contains `widths`, the number of vertices in each of 2 to 32 layers, each of width 1 to 6. It contains parallel `sources` and `targets` arrays giving 1 to 4 distinct positions at each end. `transitions[i]` lists triples `[from, to, "cost"]` between layers `i` and `i+1`. Each ordered endpoint pair can occur once per layer.
- A `truth-harness.layered-routing-certificate.v0` certificate contains `query_sha256`, the SHA-256 of the exact UTF-8 query bytes, and `frontiers`, one list per layer. Each entry is `[[position0, ...], "cost"]` in terminal-pair order. An empty frontier means no collision-free prefix reaches that layer. The starting frontier has only the ordered source positions at zero cost.
- Each file is limited to 64 KiB of UTF-8 without a BOM. One input may be `-` for stdin. Costs use canonical decimal strings, up to 128 characters on arcs and 132 for prefix costs.

For each supplied frontier, the checker validates every cost and checks that the list is complete. It constructs the next frontier by taking all simultaneous arc choices from each reachable state, discarding choices that share a destination. For each resulting state, it retains the minimum of the extended costs. The induction starts at the exact source tuple. Every accepted next entry is attained by extending a reachable prefix, and every feasible prefix arises from one of those transitions. The final target tuple's cost therefore gives the optimum. If the tuple is absent from the complete final frontier, the result is infeasible.

Exit 0 means an accepted replay with `conclusion: "optimal"` or `"infeasible"`. Exit 1 means a rejected certificate. Exit 2 means malformed input or I/O failure. The optimal case reports the exact `objective` and `lower_bound`. The checker records runtime evidence with `proof_checker_backed: false`. It explores simultaneous moves between layer states. The number of states grows with the width and pair count.

[Rotation Lock replay](../evidence/layered-routing-frontiers/README.md)

For equal-width rings with different endpoint orders, [cyclic-order bounds](CYCLIC_ORDER_ROUTING_BOUNDS.md) can certify an optimum or infeasibility without enumerating joint states.
