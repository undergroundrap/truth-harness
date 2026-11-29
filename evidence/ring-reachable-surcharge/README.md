# Reachable deviation surcharges · November 29, 2026

These frozen controls continue [Four-Label Reversal](../ring-triple-projection/README.md). The first variant adds a cost-surplus-1 arc whose origin is absent from the initial positions. The second adds a cost-surplus-1 arc whose destination is absent from the final positions. The third adds a cost-surplus-1 arc used by a feasible cost-20 witness. Each variant changes one arc, and the case, witness changes, and expected bounds were frozen before the checker runs. [Frozen variants](suite.json) · [Recorded replay](scored.json)

| Variant | Unfiltered triples | Reachable surcharges | Independent frontier |
| --- | ---: | ---: | ---: |
| Unreachable prefix | [18, 22] | **22** | **22** |
| Unreachable suffix | [18, 22] | **22** | **22** |
| Usable cheap deviation | [18, 20] | [18, 20] | **20** |

Each filtered run makes 888 arc visits across the forward and backward passes, then scans the 111 arcs for bounds. It enumerates zero joint routing states and checks a 241-byte witness. The independent frontier verifies 1,679 states with a 28,546-byte certificate for either unreachable variant and 1,795 states with a 30,419-byte certificate for the usable one. Sizes exclude the shared query. The colliding witness is explicitly rejected at layer 2.

The typed reachability theorem uses each paid arc's own legal path to supply its prefix and suffix. The executable uses exact graph sets that relax collisions between routes. For the usable cheap deviation, the label minima are `[3, 1, 3, 3]`, leaving a gap when both surcharges use the pooled minimum. [Algorithm and theorem replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#reachable-deviation-surcharges) · [Kernel acceptance receipt](kernel-reachability-receipt.json)

## Offline reproduction

Run from the repository root after image provisioning.

```powershell
docker build --target dev -t truth-harness:ring-reachable .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-reachable node evidence/ring-reachable-surcharge/replay.mjs
```
