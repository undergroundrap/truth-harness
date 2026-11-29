# Routing bounds across ambiguous separators

Two Ambiguous Routing Interfaces has two possible label assignments at each cut. Minimizing the three slices separately gives **0**. The checked table composes only compatible boundary assignments and proves the optimum **3**. The complete frontier independently verifies **3** and agrees with all eight local table values. [Frozen suite](suite.json) · [Replay output](scored.json)

The 2026-11-29 freeze continues the earlier cycle control and constructs a new four-label problem from a crossing block followed by two switching layers. At a cut, each label may use positions it can reach from its source and from which it can reach its target. The checker derives every distinct assignment and fills one matrix between adjacent cuts. Each matrix entry is a recomputed segment lower bound under its two endpoint assignments. Infeasible entries are omitted from the minimum-cost chain.

Write **I** for the original label assignment and **S** for the swap of labels 0 and 1. The first slice costs **3** for **I** and **0** for **S**. The next preserves either assignment for **0** or switches for **5**. The last costs **0** from **I** and **8** from **S**. The two zero-cost slices on either side of a boundary can use different assignments, so the minimum chain costs **3**. The signed control changes the middle switching cost to **−4**, and the preferred chain uses the free initial swap.

```truth-harness
expect: exact-computed
compute 0 + 2 - 6 + 0
```

The earlier cycle control has one ambiguous label at each cut. The other three labels force a single collision-free assignment, so the same checker certifies **25**. The independent frontier checks all 20 matrix entries across the three cases, along with each whole-graph optimum. Missing or extra matrix entries, wrong query bytes, an invalid cut or local tree, and a colliding witness all reject. [Earlier ambiguous-cut control](../ring-segments/README.md)

| Case | Cut states | Local matrix entries | Route relaxations | Reachability arc checks | Table bytes | Complete frontier bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier cycle control | 3 | 4 | 756 | 1,312 | 477 | 6,864 |
| Two Ambiguous Routing Interfaces | 4 | 8 | 283 | 424 | 304 | 691 |
| Signed flip control | 4 | 8 | 283 | 424 | 304 | 695 |

Lean and NanoDa replay the minimum-cost chain theorem for finite signed weight tables with sound entries. Exact replay checks the serialized input, enumerates assignments only at the chosen cuts, and certifies the entries and witness. Finding good cuts, handling wide interfaces within the packet budget, and checking the executable-to-kernel conversion remain open. [Acceptance receipt](kernel-interface-table-receipt.json)

```powershell
docker build --target dev -t truth-harness:ring-separator-tables .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-separator-tables node evidence/ring-separator-tables/replay.mjs
```
