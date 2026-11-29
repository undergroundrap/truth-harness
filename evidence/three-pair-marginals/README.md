# Distinguish three-path feasibility from pairwise spectra

Two frozen directed acyclic graphs have three fixed terminal pairs. Each commodity can use either of two designated paths. A shared vertex represents a forbidden combination of choices. The signed route costs are **−3**, **−2**, and **7**.

The exact two-route checker returns identical independent spectra, first-collision buckets and disjoint spectra for all three pair projections of both graphs.

| Fixed pair | Disjoint cost | Number of pairs |
| --- | ---: | ---: |
| 0 and 1 | −5 | 2 |
| 0 and 2 | 4 | 2 |
| 1 and 2 | 5 | 2 |

In the first graph every pair requires equal choices, so there are two disjoint triples at cost **2**. In the second graph the 0 and 2 pair requires opposite choices while the other two still require equal choices. The triple feasible set is empty. Thus the pairwise spectra, even with their first-collision buckets, leave the triple result unresolved.

The exact replay derives each two-choice compatibility relation from concrete vertex intersections. The two restricted routes per commodity are independently enumerated in Python. The Python oracle also finds four paths for the middle pair in the unrestricted union, including two that switch commodity. The graph statement therefore includes the edge mask for each commodity. The first oracle replay compared traversal-order indices to declared choice labels. The corrected replay checks the complete restricted route sets and maps the independently enumerated paths to the frozen labels before comparing the triples. [Frozen data](suite.json) · [Pair receipts and triple comparison](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/three-pair-marginals/replay.mjs
```

Lean and NanoDa verify the Boolean compatibility theorem linking the three pair constraints. The concrete graph-to-Boolean reduction and signed spectra are exact replay. Submit the two local Lean sources to the export proof runner. [Proof lane commands](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) · [Kernel receipt](kernel-parity-receipt.json)

The full first-collision algorithm keeps track of paths outside the colliding set. The frozen pair illustrates why an aggregate pair-only shortcut loses information. The next research step is to replay the published three-route recurrence over signed, cutoff-aware coefficient arithmetic and measure certificate size and intermediate support. [Cao, Qi and Wang, Theorem 4.1 and Lemma 4.2](https://arxiv.org/html/2611.02154v1#S4)
