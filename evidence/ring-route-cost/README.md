# Whole-route deviation costs · November 29, 2026

These frozen in-house cases test whether a whole-route calculation can find costs missed by the cheapest eligible deviation arc. In Chained Deviations one label needs two deviations to reach its target, paying 2 and 5 above the transition floors. In Cheap Arc, Expensive Exit the surplus-1 deviation forces a surplus-6 exit on the next layer. The cheapest deviating route instead pays a surplus of 5 using a later arc. [Frozen cases and controls](suite.json) · [Recorded replay](scored.json)

| Case | Weighted arc bound | Whole-route bound | Independent optimum | Edge relaxations | Frontier states | Frontier certificate | Upper witness |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chained Deviations | [2, 7] | **7** | **7** | 21 | 14 | 370 bytes | 189 bytes |
| Cheap Arc, Expensive Exit | [7, 11] | **11** | **11** | 172 | 236 | 3,572 bytes | 201 bytes |

Both lower bounds enumerate zero joint routing states. The whole-route bound is recomputed from the query. Its individual minima also match exhaustive path enumeration, which reaches the targets of labels 0, 1, and 2 on 1, 1, and 1 paths in the first case and 2, 12, and 17 paths in the second. The two reported work counters measure edge relaxations and joint frontier entries respectively. Packet sizes exclude query bytes.

Removing the second deviation in Chained Deviations disconnects label 2. The independent frontier and whole-route checker both certify infeasibility. The tampered witness makes two routes occupy the same vertex at layer 4 and is rejected.

```truth-harness
expect: exact-computed
compute 2 + 5
```

```truth-harness
expect: exact-computed
compute 3 * (1 + 0 - 2 + 4 + 0 - 1) + 5
```

[Formal recurrence and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#whole-route-surcharges) · [Kernel acceptance receipt](kernel-route-category-receipt.json)

## Offline reproduction

```powershell
docker build --target dev -t truth-harness:ring-route-cost .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-route-cost node evidence/ring-route-cost/replay.mjs
```
