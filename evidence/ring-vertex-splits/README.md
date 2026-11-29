# Vertex-split routing certificates

The four-crossing case has optimum **8** and a proved vertex-price ceiling of **0**. A six-leaf certificate closes that gap. Every single split still gives **0**. On the new Four Crossings Plus Toll Gate problem, the best single split gives **3** and a seven-leaf certificate matches the complete frontier's optimum of **11**. [Price-ceiling evidence](../ring-price-ceiling/README.md) · [Frozen suite](suite.json) · [Policies](policies.json) · [Replay output](scored.json)

The 2026-11-29 freeze pins the original graph and sets the held-out third route, tolls, expected outcomes, scoring, and malformed controls. The earlier pair must pay **8** to clear four crossings. After the third route joins, the first and third routes compete for a free move through one vertex. Taking the cheaper bypass adds **3**.

```truth-harness
expect: exact-computed
compute 8 + 3
```

For a split on a label's arrival at an interior vertex, the visit branch requires that arrival and forbids it for all other labels. The avoid branch forbids it for the named label. Every disjoint family takes exactly one branch. The checker runs the existing route-category and cyclic-order calculation under each leaf's constraints, drops infeasible leaves, and takes the minimum remaining lower bound. If every leaf is infeasible, the whole query is infeasible. A witness checks an upper bound at the original costs. Lean and NanoDa replay the tree rule under injective layer positions and sound leaf bounds. [Formal acceptance receipt](kernel-vertex-split-receipt.json)

The exploratory search traced independent cheapest paths, tried splits at their shared vertices, and retained checked policies. Replay tests all 60 single splits on the continuation and all 126 on the holdout. The original graph without its bypass has six infeasible leaves. The held-out leaf bounds are five infeasible leaves, **13**, and **11**. Supplying a vertex price at the toll gate reproduces the held-out answer. The checker rejects a wrong query digest, missing or extra subtree, endpoint split, invalid label, and colliding witness.

| Case | Frontier state entries | Frontier bytes | Policy bytes | Witness bytes | Leaf arc relaxations |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four-Crossing Price Gap | 30 | 535 | 228 | 185 | 123 |
| Four-Crossing without bypass | 17 | 379 | 228 | 0 | 104 |
| Four Crossings Plus Toll Gate | 38 | 715 | 241 | 213 | 288 |

The split checker enumerates zero joint routing states. Arc relaxations and frontier entries count different operations. The split verifier certifies the supplied tree and its numerical bounds. Finding a small tree, reusing work between leaves, and checking the JavaScript-to-Lean representation remain open in this workflow. The branching rule is established in conflict-based search. [Li et al., ICAPS 2019, Section 4](https://harabor.net/data/papers/lhsfmk-dsfmapfwcbs-icaps19.pdf)

```powershell
docker build --target dev -t truth-harness:ring-vertex-splits .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-vertex-splits node evidence/ring-vertex-splits/replay.mjs
```
