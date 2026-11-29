# Ring with Vacancies · November 29, 2026

This in-house case routes four labeled pairs through eleven layers of six ring positions. The two vacant positions can change from layer to layer. Each unit-cost arc stays in place or advances one position. One cost-3 arc goes from position 1 to 0 in the fifth transition. The targets require the first two source labels to swap. [Instance, witness, and expected outcomes](suite.json)

Any individual pair can reach its target using at most five forward moves and then stays, so its minimum is 10. Four disjoint routes using only unit arcs preserve cyclic order, even through the vacancies. The swap therefore requires the cost-3 arc, giving a lower bound of 42. The upper witness attains 42 by using the reverse arc while the adjacent route advances and the other two stay. The ring no-overtaking principle has established uses in exclusion models. This packet applies it to a constructed routing case. [Related ring model](https://arxiv.org/abs/0905.2795) · [Invariant and scope](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md)

Lean and NanoDa independently checked that different sorted endpoint orders force a change in lift order and that the resulting deviation adds at least one surcharge above the summed transition floors. The formal binding from parsed paths and arc charges to the schedule assumptions remains open. [Cost theorem and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-the-cost-bound) · [Endpoint theorem and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-the-endpoint-test)

```truth-harness
expect: exact-computed
compute 4 * 10 + (3 - 1)
```

## Comparison on the same queries

| Query | Complete frontier checker | Reachable state entries | Cyclic-order checker |
| --- | --- | ---: | --- |
| Original | Optimal at 42 | 963 | Optimal at 42 |
| Swap arc removed | Infeasible | 420 | Infeasible |
| Cheaper deviation from an unoccupied source-layer position | Optimal at 42 | 963 | Interval [41, 42] |

Both checkers receive identical query bytes for each row. The frontier count sums the accepted reachable states over all layers. Its largest original frontier has 225 states. The invariant scans 121 arcs in the original case and enumerates zero joint states. It checks one explicit feasible route family for the upper bound. The frontier certificate is 16,533 bytes, while the invariant's upper witness is 249 bytes. These byte counts exclude the shared query and compare the compact serialized inputs used by the replay.

The third row deliberately adds a cheaper deviation at a position with no source. The complete checker excludes it through reachability. The invariant scans that arc, accepts only the weaker lower bound of 41, and keeps the exact optimum unresolved in its own receipt.

[Replay script](replay.mjs) · [Recorded comparison](scored.json)

## Offline reproduction

Run from the repository root. Image provisioning may use the network.

```powershell
docker build --target dev -t truth-harness:cyclic-order .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:cyclic-order node evidence/cyclic-order-routing/replay.mjs
```
