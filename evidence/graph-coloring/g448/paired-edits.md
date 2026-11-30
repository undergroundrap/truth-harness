# Paired unit-distance edits of the Pegg–Filho graphs

This experiment asks whether one of the frozen 447-point edits needs five colors. Each edit starts from 448A or 448B, removes three original points, and inserts two distinct points with an exact unit edge between them. The two insertions cannot be colored independently. [Pinned input geometry](README.md) · [Published construction report](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html)

The November 30 literature check found the published 449-vertex construction and the authors’ reported 448-vertex examples. The 448B report describes a solver refutation with DRAT certification in progress. Searches of the author sources and recent papers found no published 447-vertex resolution. [Heule and Przybocki](https://arxiv.org/abs/2611.28518) · [Pegg and Filho’s reported examples](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html)

## Frozen scope

The exact arithmetic uses both pinned seeds and the pinned G449. The generator translated seed points along the **126** checked directions, kept a deterministic shortlist, and checked every pair of shortlist points for unit distance. It selected 24 insertion pairs per seed and ten deletion triples per pair. The **480** scheduled cases passed the coordinate-set and specified coordinate-relabeling duplicate screens against one another, the shared 447-point core, and the 672 prior edits. Their ordered case SHA-256 is `80f268460d6fdd6ce8313bbfa36afbd726c652e96b99dcf550f1a5125da7aec2`. [Frozen protocol and budgets](paired-edit-plan.json) · [Exact scheduled cases](paired-edit-scope.json)

The matched comparison gives each method up to 30 seconds per candidate on the same checked formula. The reuse arm spends part of that budget on verified prior donors and passes any remaining budget to a fresh solver, with donor phases when it reaches the solver. Both arms validate proposed colorings against the exact edges. The frozen follow-up prioritizes unconfirmed solver refutations and then the earliest remaining cases. A candidate counts as a research resolution after the exact geometry, a five-coloring, and a bound original-formula contradiction all replay.

## Regenerate the scope offline

Prepare the [pinned seeds and images](README.md#offline-replay). Mount the source at `/source`, the exact imported graphs at `/graphs`, the pinned G449 coordinates at `/upstream/G449.k21`, and a fresh writable directory at `/out`. Use the Node image with networking disabled and the freeze limits in the plan.

```bash
node /source/evidence/graph-coloring/g448/paired-edits.mjs --freeze \
  /graphs /upstream/G449.k21 /out/paired-edit-scope.json
cmp /out/paired-edit-scope.json /source/evidence/graph-coloring/g448/paired-edit-scope.json
```
