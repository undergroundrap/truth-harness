# Recover a path pair from an exact cost count

Two Tied Optima with Decoys has **79** disjoint pairs and **two** optima of cost **−5**. Choosing each route independently gives a collision. Starting from the same capped certificate, both witness searches recover paths `[0, 3, 28]` and `[1, 2, 29]`. The standalone checker verifies both paths on the original graph and confirms total cost **−5**. [Frozen suite](suite.json) · [Scores, witness, and rejected controls](scored.json)

The 2026-11-29 freeze specifies the graph, decoys, optimum, witness, and probe budget. A small exhaustive oracle checks all **81** unrestricted pairs. The grouped search tries removing contiguous groups of input edges and keeps a removal only when the smaller graph still has a pair at the checked optimum. Groups that cannot be removed are split. With four edges left, the two paths are read directly. The witness uses **180** bytes.

```truth-harness
expect: exact-computed
compute -1 - 4
```

| Search | Deletion probes | Coefficient updates during probes | Retained edges |
| --- | ---: | ---: | ---: |
| Grouped | 17 | 306 | 4 |
| Individual | 58 | 2,010 | 4 |

The one-probe control preserves the lower bound and returns a limited search. Stationary routes are recovered as one-vertex paths. Wrong query bindings, false costs, shared vertices, missing arcs, and a spectrum from another graph reject.

This case exposed a replay mismatch in the earlier cutoff feature. An intersecting prefix can survive the cutoff while every complete pair through it is above the cutoff. The computation retains that prefix internally and emits a collision bucket only when it has a complete contribution. The regression compares all emitted buckets with the exact oracle.

Lean and NanoDa replay the rule that a rejected deletion stays rejected as the available edge set shrinks. The search itself uses exact replay of query-specific coefficients. The standalone witness check uses only the original graph and the paths. The grouped probe counts depend on edge order. Formal verification of the serialized graph against the typed optimum statement remains open. [Deletion theorem receipt](kernel-deletion-receipt.json)

```powershell
docker build --target dev -t truth-harness:disjoint-dag-witness .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:disjoint-dag-witness node evidence/disjoint-dag-witness/replay.mjs
```

```powershell
$dag = 'docs/examples/lean-disjoint-dag-spectrum'
$packet = '.truth-harness/proofs/dag-witness-deletion'
./tools/lean-export-proof.ps1 -Challenge "$dag/Challenge.lean" -Solution "$dag/Solution.lean" -Theorem dag_rejected_deletion_stays_rejected -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$dag/Challenge.lean" -Theorem dag_rejected_deletion_stays_rejected -Packet $packet
```
