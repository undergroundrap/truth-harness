# Cyclic-order bounds for layered routing

Use the same fixed-pair query as the [complete frontier checker](LAYERED_ROUTING_CERTIFICATES.md). This method applies when every layer has the same width and the cyclic order of the labeled sources differs from that of their prescribed targets. Each layer is a ring in local index order. A stay or a move one position forward, including wraparound, is an ordinary move. Any other arc is a deviation.

## Check the lower bound

In one step, lift the occupied positions into increasing order on a line, repeating the first position one ring width later. Adding zero or one to each position leaves them in nondecreasing order because neighboring occupied positions are initially at least one apart. A repeat would be a collision, so every ordinary disjoint step preserves the cyclic order. The vacancies can move without changing this argument.

Let the floor of a transition be the cheapest arc cost in that transition. Every route pays at least that floor. If the terminal order differs, a feasible route family must take some deviation. Its surcharge over its own transition floor is at least the minimum deviation surcharge across the graph. The resulting lower bound is the sum of the floors over all pairs plus this single surcharge. If there are no deviations, different endpoint orders certify infeasibility. An empty transition also certifies infeasibility when the method applies. The argument allows signed integer costs.

The checker scans arcs and checks one optional route witness. A deviation may be inaccessible or unable to help realize the prescribed order. Its cost can still make the minimum surcharge loose. Complete frontiers remain useful when tighter bounds require reachability.

## Replay

```text
node tools/cyclic-order-routing-bound.mjs <query.json> [witness.json]
```

The optional `truth-harness.layered-routing-witness.v0` object has `query_sha256` for the exact UTF-8 query bytes and `paths`, one array of layer positions per pair in source order. Replay checks the endpoints, arc existence, per-layer disjointness, and exact total cost. Each input is limited to 64 KiB. One input may be `-` for stdin.

Equal checked bounds certify an optimum. A strict interval reports `bounded` with both bounds. Without a witness, the result is `lower-bound` or `infeasible`. Exit 0 means accepted evidence, 1 means rejected evidence or an inapplicable query, and 2 means invalid input or an I/O error. The receipt has `proof_checker_backed: false` and records the number of arcs considered for the lower bound and zero enumerated joint states.

[Ring with Vacancies replay and comparison](../evidence/cyclic-order-routing/README.md)
