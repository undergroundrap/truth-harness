# Checking the edit rules for all 672 frozen G449 graphs

Each edit starts from the same exact G449 edge list, deletes three original vertices, and adds one of twelve fixed points with its own neighbor list. The original [packed coloring proof](packed-neighborhood-proof.md) takes packed edge words as inputs. The proof here derives those words from the removal and insertion schedules in Lean. The independent exact replay still binds the concrete base edges, insertions, and edits to the coordinates. [Frozen scope and witnesses](four-colorings-of-g449-edits.md)

The proof includes all **2,198** original edges and all **449** possible links to the inserted vertex. A link contributes to a case only when its original endpoint survives and the edit's neighbor word contains it. An original edge contributes exactly when both its endpoints survive. The direct proof checks the two schedules for each vertex, the endpoint list, and the packed bit intersections that certify proper coloring. Removing the three isolated labels gives a coloring on 447 vertices. [Edit model](../../docs/examples/lean-graph-coloring/EditSchedule.lean)

For the direct schedule, Lean and NanoDa replay 92 individual statements, including the closing implication. The 11,979,829-byte joined export reaches the 60-second cap in both checkers. The first optimization checks the union of all deleted labels and the union of all neighbors of inserted points. A vertex outside either union has a constant schedule for that operation. The joined export of that version passes NanoDa in 26.990 seconds and reaches the Lean cap. [Sparse schedule model](../../docs/examples/lean-graph-coloring/SparseEditSchedule.lean)

The factored proof uses the same ordered edits and witnesses. The 672 cases have 56 rows of twelve insertions in identical order. Each row has its own three-vertex removals for each insertion, while adjacency of the inserted point depends only on the insertion. Lean checks all row widths and proves that concatenating those rows repeats the twelve-bit adjacency pattern. Deletion schedules retain their original order and use the exact union of affected labels. The joined export is **12,299,692 bytes** and replays in **38.022 seconds** in Lean and **21.315 seconds** in NanoDa. [Repeated schedule model](../../docs/examples/lean-graph-coloring/StripedEditSchedule.lean) · [Comparative replay receipt](witness-reuse/complete/edit-schedule-receipt.json)

The changed-color and changed-edge-word controls fail Lean reduction. The variants that use an exact removal union check that changing that union also fails. All versions reuse the same problem key for the 672 checked graphs.

A fresh Git archive replay regenerated the same factored statement and proof exports and checked all 93 components in both kernels. It also replayed the joined theorem again. A separate [coordinate proof](g449/insertion-geometry.md) checks the twelve insertion neighbor lists in both kernels.

## Offline replay

Use the [pinned coordinate input, Node image, and proof image](README.md#offline-replay). In a network-disabled container, mount the repository at `/source`, the original coordinate file at `/inputs/G449.k21`, and a fresh writable directory at `/evidence`.

```bash
node /source/evidence/graph-coloring/edit-neighborhood-sources.mjs --striped \
  /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json \
  /source/evidence/graph-coloring/witness-reuse/complete/witnesses.json /evidence
```

Omit `--striped` for the direct schedule and use `--sparse` for the union checks without factoring the repeated insertion schedule. Replay each generated source directory with the [partitioned proof gate](../sorting-network/composed-bounds/replay-modules.ps1) using `-ControlKind kernel-reduction -MeasureCombined` and a fresh output directory.
