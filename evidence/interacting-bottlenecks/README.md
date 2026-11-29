# Interacting bottlenecks · November 29, 2026

Double Gate is a new synthetic DAG with three fixed pairs. Selected capacity-one arcs A and B have indices `2` and `8`. Source 0 can use A, source 2 can use B, and source 1 can use either or both on one path. The graph, qualification criteria, checker sources, and agent prompt were frozen before two fresh contexts received the problem. [Case](suite.json) · [Protocol](protocol.md) · [Frozen prompt](freeze.json)

| Checked constraints in the lower bound | Lower bound | Same feasible upper bound | Result |
| --- | ---: | ---: | --- |
| A only | 19 | 22 | Bounded |
| B only | 19 | 22 | Bounded |
| A and B jointly | 22 | 22 | Optimal |

With A alone, the relaxed costs can charge source 1 and source 2 for using B at the same time. With B alone, source 0 and source 1 can both use A in the lower bound. The two-arc partition accounts for both owners. Giving both arcs to source 1 yields a branch bound of 23. The minimum is 22 with A owned by source 0 and B owned by source 2. Topological shortest-path dynamic programming supplies the four per-pair states and the bound uses only the owner matrix. [Single-arc and joint qualification receipts](scored.json) · [Verifier and scope](../../docs/TWO_BOTTLENECK_ROUTING_BOUNDS.md)

## First submissions

Both fresh agents returned the checked profile, branch matrix, and cost-22 fixed witness. One submission replayed all the way to an exact optimum. The other agent put the two arc indices in an object with keys `A` and `B`, so its upper witness replayed and its lower packet was invalid. The frozen prompt named the field without explicitly requiring an array. The original response remains in the score, and the usage guide now spells out the array format. [Raw submissions](responses.json) · [Independent module and joined scores](scored.json)

The controls reject a fabricated both-state path cost, a repeated partition arc, a nonunit selected capacity, and an upper witness that overuses a contested arc. The result is exact runtime evidence for this one instance. The method retains two selected capacity constraints and can remain loose when other arcs interact. [Controls](scored.json)

## Offline reproduction

Run from the repository root. Image provisioning can require internet. The replay itself runs offline. The historical image ID binds the packet. Docker selects the runtime by tag.

```powershell
docker build --target dev -t truth-harness:two-bottleneck-evidence .
$binding = (Get-Content -Raw evidence/interacting-bottlenecks/freeze.json | ConvertFrom-Json).image
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges `
  truth-harness:two-bottleneck-evidence node evidence/interacting-bottlenecks/study.mjs score $binding
```
