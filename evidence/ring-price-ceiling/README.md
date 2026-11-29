# Four-Crossing Price Gap · November 29, 2026

This frozen in-house case has two labeled routes. Four zero-cost tracks cross in alternating pairs at four distinct layers. The complete frontier reports infeasibility when the bypass is removed. Adding the cost-8 bypass gives a disjoint witness at 8 and an independently checked optimum of 8. [Frozen tracks and controls](suite.json) · [Recorded replay](scored.json)

Two relaxed families use the four cheap tracks once each. Each family uses legal source-to-target paths and meets the cyclic-order condition. A collision in one family occurs at a position unused by the other family at that layer. Their equal-weight average therefore satisfies every arrival capacity, with mean cost 0. The 276-byte mixture checks that every nonnegative vertex-price lower bound is at most 0. The zero price packet attains that ceiling. This gap holds over the full price domain. [Mixture theorem and replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#certify-a-price-ceiling) · [Kernel acceptance receipt](kernel-mixture-ceiling-receipt.json)

The independent frontier checks 30 state entries in a 535-byte certificate, and the feasible upper witness is 185 bytes. Sizes exclude the query. The mixture checker verifies two listed families and their weighted occupancy. The controls reject a wrong query digest, excess average occupancy, a wrong target, and a family missing a required changed triple. A zero weight is invalid.

```truth-harness
expect: exact-computed
compute (1 * 0 + 1 * 0) / (1 + 1)
```

## Offline reproduction

```powershell
docker build --target dev -t truth-harness:ring-price-ceiling .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-price-ceiling node evidence/ring-price-ceiling/replay.mjs
```
