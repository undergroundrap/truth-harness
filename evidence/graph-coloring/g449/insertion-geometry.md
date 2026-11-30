# Exact unit edges to the twelve frozen insertion points

The geometry proof checks the **5,388 pairs** between the 449 original G449 points and the twelve inserted points in the frozen edit scope. It binds the **103 unit edges** between those two sets in the coefficient model. Each ordered pair in the statement uses an original label below 449 and an insertion label at or above 449. [Frozen edits](../research-scope.json) · [Original coordinate proof](coordinate-proof.md)

The generator uses the exact original coordinates and recomputes the frozen scope. In Lean, the modular projection scans the two sets and excludes every pair outside the recorded edge list. Polynomial quotient identities for **65** oriented differences check that all listed edges are unit edges. The general cut theorem ensures the left and right points of a claimed pair occur in the appropriate input lists. Lean rejects changing the projection or giving an edge an invalid coordinate-block reference. [Cut theorem](../../../docs/examples/lean-graph-coloring/CyclotomicCut.lean)

The first joined proof checks a polynomial identity separately for each oriented difference. It reaches the 60-second limit in Lean and replays in 47.587 seconds in NanoDa. Reversing a difference negates both factors in its squared norm, so the two orientations can share a proof. Checking **40** identities and reusing them for all 65 orientations brings the same statement to **36.710 seconds** in Lean and **21.718 seconds** in NanoDa. [Sign symmetry theorem](../../../docs/examples/lean-graph-coloring/CyclotomicUnitSymmetry.lean) · [Comparative replay receipt](insertion-geometry-receipt.json)

These neighbor lists supply the edit schedules in the [672-coloring proof](../edit-neighborhood-proof.md). The independent executable replay also reconstructs all twelve neighbor lists directly from the coordinates. The bridge to Euclidean distance has separate [Lean compilation evidence](euclidean-proof.md).

## Offline replay

Use the [pinned input and images](README.md#offline-replay). Mount the repository read-only at `/source`, the pinned coordinate file at `/inputs/G449.k21`, and a fresh writable directory at `/evidence`. Run the source generator in the offline Node image.

```bash
node /source/evidence/graph-coloring/g449/residue-sources.mjs --insertions \
  /inputs/G449.k21 /source/evidence/graph-coloring/research-scope.json /evidence
```

Run the [partitioned proof gate](../../sorting-network/composed-bounds/replay-modules.ps1) with `-ControlKind kernel-reduction -MeasureCombined`. Use `--insertions-oriented` to reproduce the first proof. The original G449 invocation produces the same source digest with this extension.
