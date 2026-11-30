# Packed proof for the 672 frozen G449 edits

Lean and NanoDa replay one theorem asserting the existence of a proper four-coloring for each of the 672 packed graphs. This checks the same witnesses as the two executable replays and shares their tally key. The four-colorings apply to the frozen neighborhood. [Research note and scope](four-colorings-of-g449-edits.md)

An edge has one bit for each case in which it exists. For each vertex and color, another word lists the cases in which that color is available. The checker requires a color at every vertex and checks that the intersection of the edge word and the two endpoint words for any one color is empty. The soundness theorem picks an available color at each vertex and uses the corresponding edge bit to rule out equal colors on adjacent vertices. [Lean model](../../docs/examples/lean-graph-coloring/PackedColoring.lean)

The proof uses 450 labels, including one for the inserted point. In each graph the three deleted labels are isolated. Restricting the resulting coloring to the remaining labels gives the witness on 447 vertices. The generator checks that the active endpoints match the exact graph in every case, including all **1,469,477** edge incidences. The kernel theorem starts from those packed edge words. The independent Python replay rebuilds the coordinate scope and checks the original, unpacked witnesses. [Packed input](witness-reuse/complete/packed-input.json) · [Independent replay receipt](witness-reuse/complete/independent-receipt.json)

There are **2,299** endpoint pairs and **120** distinct schedules. The edge proof checks **9,196** color intersections of words whose bits represent the 672 cases. The combined export is **9,185,590 bytes** from 626,082 bytes of Lean source. It replayed in 26.139 seconds in Lean and 31.745 seconds in NanoDa under a 1 GiB limit. All 46 component statements also replayed. Lean rejected changing the available color of vertex 1 to allow a monochromatic edge `(0, 1)` in case 0. [Replay receipt](witness-reuse/complete/packed-receipt.json)

The [edit-rule proof](edit-neighborhood-proof.md) also checks how the original edges, deletion sets, and insertion neighbor lists produce the packed words. It replays as one theorem in both kernels and uses the same tally key.

## Offline replay

Use the pinned coordinate input and [offline proof images](README.md#offline-replay). Mount the repository at `/source`, the pinned coordinates at `/inputs/G449.k21`, and a fresh writable directory at `/evidence` in the Node image. Run the source generator.

```bash
node /source/evidence/graph-coloring/packed-neighborhood-sources.mjs \
  /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json \
  /source/evidence/graph-coloring/witness-reuse/complete/witnesses.json /evidence
```

Pass the generated source directory to the [proof gate](../sorting-network/composed-bounds/replay-modules.ps1) with `-ControlKind kernel-reduction -MeasureCombined` and a fresh output directory.
