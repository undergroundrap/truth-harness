# Exact geometry of the two reported Pegg–Filho graphs

MathWorld gives the authors' reports of two 448-vertex unit-distance graphs. It records 2,190 edges for 448A and 2,191 for 448B, also called the Galois graph. The second replaces one point of the first. The authors report that CaDiCaL ruled out a four-coloring of 448B, with DRAT certification in progress at the time of the report. The downloadable notebook includes the exact vertex coordinate expressions for both graphs. [MathWorld summary and notebook](https://mathworld.wolfram.com/Pegg-FilhoGraphs.html)

The notebook reader parses just the two coordinate lists as data. It expresses each rational sine and cosine term using the primitive 84th root `t = exp(iπ/42)`. It then combines the real and imaginary components using `i = t^21`, reduces with `Φ84(T) = Φ42(T²)` and checks that every odd coefficient vanishes. Multiplying by 49 gives twelve integers in the same basis used by Heule and Przybocki. The importer verifies the notebook's exact digest and does its geometry with the pinned arithmetic from their G449 release. [Notebook receipt](notebook-receipt.json) · [G449 artifact pins](../g449/upstream.json)

The JavaScript verifier independently checks all **100,128** point pairs in each graph. It confirms the one-point exchange and reconstructs the shared graph, which has **447 vertices and 2,184 edges**. The point unique to 448A has six neighbors in the shared core, and the point unique to 448B has seven. A missing edge fails replay. [Independent geometry receipt](geometry-receipt.json)

The shared graph has 395 coordinates in common with the pinned G449 in the original coordinate frames. None of the 672 frozen G449 edits has the shared graph's edge count and multiset of pairs of vertex degree and incident triangle count. This invariant excludes isomorphism to every tested edit. The geometry receipt concerns the point sets and unit-distance edges. [Frozen G449 result](../four-colorings-of-g449-edits.md)

## Shared-core coloring

The 447-vertex core remains unresolved. A 90-second CaDiCaL run stopped at 347,778 conflicts. The interrupted run emitted 194,478,892 bytes of partial LRAT and reached no solver verdict. A separate trial projected all seven checked rotations of the G449 donor onto the exact shared points. Each projection retained 394 vertex colors and left 53 vertices uncolored. Recoloring within one or two hops of the missing vertices, with 2,048 nodes per attempt, found no complete witness in 14 attempts. [SAT attempt](shared-447-attempt.json) · [Frozen transfer rules](shared-447-reuse-plan.json) · [Transfer replay](shared-447-reuse.json)

These data support a wider follow-up with both 448-vertex seeds. A coordinated edit can remove three original points and insert two with a unit-distance edge between them. Their adjacency couples the two color choices, which the single-insertion G449 scope could never test. Freeze the point generator, candidate schedule, and resource budget before running that search.

The [paired-edit protocol](paired-edits.md) freezes that experiment and its 480 exact cases.

## Offline replay

Download the [notebook](https://mathworld.wolfram.com/notebooks/GraphTheory/Pegg-FilhoGraphs.nb) and use the [pinned G449 checkout and Docker images](../g449/README.md#offline-replay). The notebook is 34,357,220 bytes and its SHA-256 is `133cadbae598ac3972d4efdf4580028e6eede70b557cf22cc26420ce48b94b2f`. Mount it at `/inputs/Pegg-FilhoGraphs.nb`, the pinned author checkout at `/upstream`, the repository at `/source` and a fresh host directory at `/graphs`. The notebook remains a read-only input file.

Run the data import in the offline Python container with bytecode output disabled.

```bash
PYTHONDONTWRITEBYTECODE=1 python3 /source/evidence/graph-coloring/g448/import-notebook.py \
  /inputs/Pegg-FilhoGraphs.nb /upstream/build.py /graphs
```

Run the independent check in the offline Node container.

```bash
node /source/evidence/graph-coloring/g448/verify-graphs.mjs /graphs /upstream/G449.k21
```

Pass an optional fresh writable output directory as the final argument to regenerate the shared graph and its ordered four-color DIMACS. The labeled graph and exact formula are pinned before the bounded solver attempt. [Frozen shared-core plan](shared-447-plan.json)

For the SAT retry, mount the generated query directory read-only at `/input` with a byte-exact copy of `shared-447-plan.json` named `plan.json`. Mount the pinned author-built binaries at `/tools` and a fresh writable directory at `/out`. Run `bash /source/evidence/graph-coloring/g448/replay-shared-447.sh` with the fixed limits in the plan. For the deterministic transfer replay, use the offline Node image.

```bash
node /source/evidence/graph-coloring/g448/transfer-shared-447.mjs /graphs /upstream/G449.k21
```
