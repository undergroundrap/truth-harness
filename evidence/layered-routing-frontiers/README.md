# Rotation Lock · November 29, 2026

Three fixed pairs occupy three positions on each of seven layers. Each unit-cost edge either keeps the current position or advances it by one modulo three. A single cost-2 edge from position 1 to position 0 in the middle allows a swap. The requested targets transpose the first two positions. Find the minimum total cost of three vertex-disjoint routes. [Instance and expected outcomes](suite.json)

Every pair has an individual cost-6 route. Every window of three steps also admits three disjoint route segments, each lying on an individually shortest full route for its pair. The saved replay checks the four window witnesses. Outside a tested window, their extensions may share vertices.

Across a full layer, a simultaneous move using unit edges must either keep all positions or rotate them all. A route that advances forces the next to advance to avoid a collision. Composing these moves preserves cyclic order, so they cannot realize the target transposition. At the layer containing the additional edge, using that edge forces the other two moves and implements the swap. A global disjoint witness uses the swap and otherwise stays in place. Its costs are 6, 7, and 6.

```truth-harness
expect: exact-computed
compute 6 + 7 + 6
```

The replay checks each supplied frontier and retains 30 reachable state entries across all seven layers in the original case. The checker derives the exact optimum from the final target tuple. Each control changes the same query at a single edge.

| Query | Checked result |
| --- | --- |
| Original | Optimum 19, one unit above the independent bound of 18 |
| Swap edge discounted to 1 | Optimum 18 |
| Swap edge removed | Infeasible |
| Reachable state deleted from original certificate | Certificate rejected at the affected layer |

Rotation Lock is a constructed benchmark. The position-based approach draws on known disjoint-paths dynamic programming, and the new checker is scoped to bounded adjacent-layer graphs. [Checker scope and argument](../../docs/LAYERED_ROUTING_CERTIFICATES.md)

[Replay script](replay.mjs) · [Recorded receipt](scored.json)

## Offline reproduction

Run from the repository root. Image provisioning may use the network. The replay runs offline.

```powershell
docker build --target dev -t truth-harness:rotation-lock .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:rotation-lock node evidence/layered-routing-frontiers/replay.mjs
```
