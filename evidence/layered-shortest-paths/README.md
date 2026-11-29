# Crossed Layers · November 29, 2026

Given three fixed terminal pairs on a positive-integer four-layer DAG, find the minimum total cost of vertex-disjoint routes. Each route visits one vertex per layer in order. The graph and witnesses are an in-house Truth Harness case. The use of a separate shortest-path subgraph for each pair comes from the setup of [Cao, Qi, and Wang, §3.1](https://arxiv.org/html/2611.34013v1#S3.SS1).

The exact distance certificates give individual minima of 4 for all three pairs. Every two pairs can take vertex-disjoint shortest routes. Each middle layer also admits a matching when checked independently. The two layer matchings can use transitions from different routes, so whether they can coexist depends on the middle arcs.

## Replayable argument

Name the first middle layer `a,b,c` and the second `x,y,z`, in graph order. A middle arc belongs to a pair's shortest-path subgraph exactly when it has both terminal arcs and their three costs sum to the pair's checked minimum.

| Pair | Middle transitions on shortest routes |
| --- | --- |
| 0 | `a→x`, `b→y` |
| 1 | `a→y`, `b→z` |
| 2 | `c→x`, `c→z` |

Pair 2 must take `c`, which leaves two possible assignments in the first middle layer. Condition the second layer on each assignment and reuse the Hall witness checker.

| First layer in pair order | Hall-deficient pairs | Their second-layer neighbors |
| --- | --- | --- |
| `a,b,c` | 0, 1, 2 | `x,z` |
| `b,a,c` | 0, 1 | `y` |

Both branches are infeasible at the individual shortest costs. Any disjoint route family therefore pays at least one additional unit by integrality. The submitted family costs 4, 5, and 4, so the optimum is 13. The script checks the pairwise witnesses, both independent matchings, both Hall certificates, and the full disjoint upper witness. It also checks that the unconditioned second-layer Hall submission fails.

```truth-harness
expect: exact-computed
compute 4 + 5 + 4
```

The replay gives exact runtime evidence for this constructed instance. The graph-to-assignment argument is explicit and the binding is checked by the case script. Kernel verification of that binding and a general method for compressing many layer assignments remain open in this workflow.

[Graph and witnesses](suite.json) · [Replay script](replay.mjs) · [Recorded receipt](scored.json)

## Offline reproduction

Build the image from the repository root. Image provisioning may use the network. The replay runs with networking disabled.

```sh
docker build --target dev -t truth-harness:crossed-layers .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  truth-harness:crossed-layers node evidence/layered-shortest-paths/replay.mjs
```
