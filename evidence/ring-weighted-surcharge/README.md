# Weighted cyclic-order surcharges · November 29, 2026

These two in-house routing cases and the oracle configuration were frozen before evaluating the weighted checker. Shifted Asymmetric Reversal assigns one label a cheap deviation with surcharge 2, while any second deviating label pays at least 9. In Asymmetric Local Swap a surcharge-1 deviation is available to label 0, but one changed triple omits label 0. Any feasible path family must pay the surcharge 7 of another label. Both checked witnesses attain the resulting lower bound. [Frozen cases](suite.json) · [Recorded replay](scored.json)

| Case | Pooled reachable bound | Weighted bound | Frontier states | Frontier certificate | Upper witness |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shifted Asymmetric Reversal | [8, 15] | **15** | 1,398 | 23,119 bytes | 233 bytes |
| Asymmetric Local Swap | [21, 27] | **27** | 800 | 13,737 bytes | 225 bytes |
| Usable cheap deviation continuation | [18, 20] | **20** | 1,795 | 30,419 bytes | 241 bytes |

The independently checked complete frontier matches the weighted objective in every row. Each weighted run enumerates zero joint routing states and uses 16 anchored states and 12 rank comparisons after its per-label reachability and cost scans. The checker recomputes the lower bound from the query. The sizes in the table exclude query bytes. The continuation carries over the [earlier usable-deviation control](../ring-reachable-surcharge/README.md). The colliding witness is rejected at layer 1.

```truth-harness
expect: exact-computed
compute 4 + 2 + 9
```

```truth-harness
expect: exact-computed
compute 20 + 7
```

## Independent oracle

The oracle computes each changed triple using the three linear target orders that preserve its cyclic orientation. It then enumerates deletion subsets and checks every changed triple, including forbidden deletions. This comparison covers all 874 relative cyclic orders of one to seven labels with five frozen weight patterns, for 4,370 instances. The oracle checks 503,630 subsets. The anchored algorithm computes 201,595 states. Both agree on every cost and on all 1,227 infeasible instances. These are operation counts for different units.

The Lean and NanoDa receipts check a projected deviation theorem and the anchored order equivalence. The JavaScript solver's correctness evidence combines the argument in the proof notes with the independent exact oracle. [Theorems and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#weighted-cyclic-order-surcharges) · [Projected triple receipt](kernel-projected-triple-receipt.json) · [Anchored equivalence receipt](kernel-anchored-receipt.json)

## Offline reproduction

```powershell
docker build --target dev -t truth-harness:ring-weighted .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-weighted node evidence/ring-weighted-surcharge/replay.mjs
```
