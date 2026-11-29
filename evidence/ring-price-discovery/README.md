# Vertex price discovery · November 29, 2026

Two Required Vertex Prices sends both routes through two successive cheap bottlenecks when considered independently. A feasible family pays 4 to detour around the first bottleneck and 6 to detour around the second. The graph, witness, single-price controls, cap, and relaxed reference paths were frozen before evaluating the producer. [Frozen inputs](suite.json) · [Recorded search and replay](scored.json)

| Method | Checked interval |
| --- | ---: |
| Whole-route bound | [0, 10] |
| Price the first bottleneck | [4, 10] |
| Price the second bottleneck | [6, 10] |
| Rediscovered prices 4 and 6 | **10** |
| Rediscovery with each price capped at 3 | [6, 10] |

The successful run records five priced or solver rounds, including the unpriced starting round. The verifier checks the 180-byte price packet and 177-byte upper witness and enumerates zero joint states. The complete frontier independently checks five state entries in a 233-byte certificate. Sizes exclude the shared query. The producer also rediscovers the single price 4 on the earlier Priced Clockwise Swap and replays its optimum 5. Its tampered-witness control is rejected at layer 1 before price search.

For the capped control, the frozen reference family has cost zero and overuses just the two bottleneck vertices, once each. Its priced value after deduction is at most the sum of those two prices. That sum is at most 6 in the capped box, and an independently verified packet attains 6. The replay checks the reference paths and this ceiling with exact arithmetic. [Producer and verifier scope](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#find-vertex-prices)

```truth-harness
expect: exact-computed
compute 4 + 6
```

```truth-harness
expect: exact-computed
compute 2 * 3
```

## Offline reproduction

```powershell
docker build --target dev -t truth-harness:ring-price-search .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-price-search node evidence/ring-price-discovery/replay.mjs
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-price-search node evidence/ring-price-discovery/replay.mjs --rediscover
```

The first run replays saved price packets, path traces, and the mathematical cap bound with no solver call. The second uses the image's Z3 to repeat discovery and independently checks the resulting packets. The price choice and round count can vary with the solver. [Kernel receipt for price deduction](../ring-vertex-prices/kernel-vertex-price-receipt.json)
