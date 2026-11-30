# Four-colorings of 672 frozen G449 edits

Ocean Bennett · Truth Harness · November 30, 2026

## Statement

Every graph in the following finite family has a proper four-coloring. Begin with the exact coordinates of Heule and Przybocki’s G449. Add each of the twelve points selected by the frozen insertion rule. For each insertion, choose the four adjacent and four nonadjacent original vertices of lowest degree, breaking ties by original vertex ID. Delete each triple from that eight-vertex set. Each graph retains 446 original points and one inserted point, with an edge precisely when the distance is one. There are 56 deletion triples per insertion and 672 distinct labeled edits. [G449 paper](https://arxiv.org/abs/2611.28518) · [Frozen rules](research-plan.json) · [Exact scope](research-scope.json)

The insertion rule forms points by adding one of the 98 oriented G449 edge differences to an original point. It ranks the 28,882 distinct new points by how many such differences connect them to an original point, breaking ties by the lexicographic order of their twelve integer coefficients. The twelve selected points and their degree-based deletion pools are fixed by this rule.

## Evidence

The certificate gives the 447 assigned colors for each edit in frozen order. The Node replay reconstructs the instance from the pinned coordinates and checks each assignment. A second replay uses the authors’ pinned Python arithmetic to reconstruct the 100,576 original point pairs and 5,388 insertion-to-original pairs, reproduce the ordered edit list, and check 1,469,477 edges across the 672 assignments. Both reject a control that gives the same color to the endpoints of a retained edge. [Certificate](witness-reuse/complete/witnesses.json) · [Node receipt](witness-reuse/complete/receipt.json) · [Independent receipt](witness-reuse/complete/independent-receipt.json)

Lean and NanoDa also check the whole witness batch in a single proof. They verify the colors of the packed graphs. The independent executable replays establish that those graphs match the exact coordinate scope. [Packed proof and replay](packed-neighborhood-proof.md)

Exact rotation reduced the search to 372 classes. A verified 447-vertex witness supplied colors for a 448-vertex deletion subgraph, whose witness both Lean and NanoDa accepted. Restriction, rotation, and bounded recoloring then supplied witnesses for the full edit family. The method and failed comparisons are recorded separately from the direct proof. [Search and witness reuse](witness-reuse.md)

The statement concerns the listed edits. The existence of a five-chromatic unit-distance graph with at most 447 vertices remains open in the coverage catalog. [Coverage](../COVERAGE.md)

## Direct offline replay

Prepare the [pinned G449 checkout and offline images](g449/README.md#offline-replay). Mount the repository read-only as `/source` and the pinned G449 checkout read-only as `/upstream`. Use a network-disabled, read-only container with two CPUs, 1 GiB, and 64 PIDs. The following commands check the complete certificate without rerunning the search.

```bash
node /source/evidence/graph-coloring/verify-neighborhood.mjs /upstream/G449.k21 /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/witness-reuse/complete/witnesses.json
python3 /source/evidence/graph-coloring/verify-neighborhood.py /upstream /source/evidence/graph-coloring/research-scope.json /source/evidence/graph-coloring/witness-reuse/complete/witnesses.json
```
