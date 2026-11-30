# Reuse across exact unit-distance edits

All **672** frozen three-delete, one-insert edits of G449 are four-colorable. Exact rotation partitions the edits into 372 classes. Borrowed witnesses and bounded recoloring resolved every class, and an independent replay checked each supplied coloring directly. [Frozen search](research-447.md) · [Research note](four-colorings-of-g449-edits.md)

## Recover a larger witness

The first search and rotation pass excluded 214 edits. We projected their available witnesses onto eight of the single-deletion subgraphs, ordered by how many frozen edits reuse the deleted vertex. To fill missing colors, we released vertices within three hops and allowed up to 2,048 search nodes per attempt. After 1,591 attempts, the witness from edit 12 gave a proper four-coloring of the 448-vertex subgraph that drops original vertex 1. The successful completion used 31 nodes. [Donor search and witness](witness-reuse/donor-study.json)

Exact coordinate arithmetic reconstructed all **100,128** point pairs and **2,189** edges of that subgraph. Both kernels accepted the stated four-color witness in a **2,180,969-byte** export. The control makes the first edge monochromatic and fails Lean reduction. [Geometry receipt](witness-reuse/donor-geometry.json) · [Dual-kernel receipt](witness-reuse/donor-receipt.json)

Restricting the donor to each compatible retained vertex set and filling the inserted vertex checks **21** more edits. Rotating the donor, checking all seven resulting witnesses, and applying them to the same frozen scope checks **21** additional edits. The resulting census excludes **256 edits in 108 classes**. [Rotated donor witnesses](witness-reuse/donor-rotations.json) · [Census](witness-reuse/donor-census.json)

## Select applicable witnesses first

A prior witness assigns colors to most of the original vertices in a new edit. We rank those witnesses by the number of retained vertices whose colors are missing, then by the number of distinct known colors already present on the inserted vertex's neighbors, then by source index. Each arm tries at most 64 witnesses per class, releases only a two-hop neighborhood, and allows up to 256 search nodes per completion. The arms start each round with the same fixed witness bank. We recheck each accepted witness on the exact candidate graph, apply all exact rotations, and deduplicate the resulting classes before the next round.

| Round | Classes tested | Original order | Ranked order | Edits excluded after rotation | Classes excluded after rotation |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](witness-reuse/round-1/plan.json) | 264 | 43 | 122 | 484 | 230 |
| [2](witness-reuse/round-2/plan.json) | 142 | 0 | 32 | 537 | 262 |
| [3](witness-reuse/round-3/plan.json) | 110 | 0 | 10 | 548 | 272 |

In round 1 the ranked order used 10,224 witness attempts and the original order used 14,410. Round 3 left 124 edits in 100 classes. Skipping projected witnesses that differ only by a permutation of their color names found no additional colorings under the same cap. [Round 1 timings](witness-reuse/round-1/timings.jsonl) · [Round 3 census](witness-reuse/round-3/census.json) · [Palette-equivalence comparison](witness-reuse/distinct/plan.json)

The final trial released vertices within three hops and used up to 2,048 search nodes per completion. Both arms still tried at most 64 witnesses per class. The second round used all the colorings checked in the first.

| Round | Classes tested | Ranked | Ranked after skipping palette-equivalent witnesses | Edits excluded after rotation | Classes excluded after rotation |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](witness-reuse/wide/round-1/plan.json) | 100 | 83 | 84 | 649 | 356 |
| [2](witness-reuse/wide/round-2/plan.json) | 16 | 16 | 16 | 672 | 372 |

The complete certificate supplies a separately checkable witness for every physical edit, including all rotated cases. A later prior-art check found Erik deNeve’s report of a smaller five-chromatic graph on 440 vertices. [Full certificate](witness-reuse/complete/witnesses.json) · [Direct replay](witness-reuse/complete/receipt.json) · [Independent replay](witness-reuse/complete/independent-receipt.json) · [G440 evidence](g440/README.md)

## Offline replay

Mount the repository and [the pinned coordinate file](g449/README.md#offline-replay) read-only, and mount an empty output directory. Run the following command in the [offline Node solver image](README.md#offline-replay) with two CPUs, 1 GiB, 64 PIDs, and no network. The script regenerates the seed witnesses, donor, ranked results, and rotation census and compares the resulting evidence files. Solver and replay timing measurements vary across runs.

```bash
bash /source/evidence/graph-coloring/replay-witness-reuse.sh /inputs/G449.k21 /evidence
```

For the kernel receipt, run `candidate-witness-input.mjs --donor` with the pinned coordinates, `research-scope.json`, `witness-reuse/donor-study.json`, and a fresh output file. Use `witness-sources.mjs --graph` on that file, then run the [partitioned Lean and NanoDa proof replay](g449/README.md#offline-replay).
