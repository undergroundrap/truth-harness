# Vertex price certificates · November 29, 2026

The inputs, proposed prices, witnesses, and controls were frozen before evaluating the new verifier. In Priced Clockwise Swap, one label must occupy position 4 at layer 1, and another label's cheapest deviation arrives at that same vertex. The price of 4 raises the cost of that deviation from 1 to 5 after the capacity deduction. The independently cheapest paths can still ignore the cyclic-order change at cost zero after the deduction. The cyclic-order constraint forces a deviating route and closes the bound at 5. [Frozen cases and prices](suite.json) · [Recorded replay](scored.json)

| Case | Unpriced order bound | Priced independent bound | Combined bound | Complete frontier |
| --- | ---: | ---: | ---: | ---: |
| Priced Clockwise Swap | [1, 5] | [0, 5] | **5** | **5** |
| Same-Order Shared Vertex | [0, 5] | **5** | **5** | **5** |

The priced scan uses 77 and 8 single-route edge relaxations respectively and enumerates zero joint states. For the swap, the vertex price packet is 170 bytes and the upper witness is 201 bytes. The independent frontier verifies 68 state entries in a 1,134-byte packet. For the same-order case, those sizes are 170 and 169 bytes, while the frontier verifies 3 entries in 203 bytes. Sizes exclude the shared query.

The controls reject a mismatched query digest, duplicate vertex, and source-layer price. A negative amount is invalid. The colliding witness is rejected at layer 1. The published numerical results use feasible witnesses at the original costs. [Price deduction proof and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#vertex-price-certificates) · [Kernel receipt](kernel-vertex-price-receipt.json)

```truth-harness
expect: exact-computed
compute 4 + 5 - 4
```

## Offline reproduction

```powershell
docker build --target dev -t truth-harness:ring-vertex-prices .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-vertex-prices node evidence/ring-vertex-prices/replay.mjs
```
