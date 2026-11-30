# Color exclusivity and triangle anchors

A proper four-coloring assigns one value to each vertex. Adding the six pairwise color exclusions for each vertex therefore preserves satisfiability. On a triangle, the three vertex colors are distinct. Three palette transpositions can assign that triangle the colors zero, one, and two while preserving every edge inequality.

The [general Lean theorem](../../docs/examples/lean-graph-coloring/ColoringNormalization.lean) proves equisatisfiability under the three edge hypotheses. Lean and NanoDa also check the exact 96 ordered clauses emitted for the Moser spindle. Dropping an edge hypothesis from the trusted theorem causes statement comparison to reject the packet. [Proof receipt](normalization/receipt.json) · [Limits and control](normalization/control.json)

The [frozen search comparison](normalization-plan.json) evaluates the base and normalized formulas on the same 24 local edits with identical solver flags and per-case limits. A SAT result counts only after an exact proper four-coloring of its original candidate graph is checked.

The base formula gives one exact witness and times out on 23 cases. The anchored formula gives two exact witnesses on different cases and times out on the other 22. Their recorded solver times are 690.860 and 691.736 seconds. [Matched replay](research-447.md)

On any actual triangle, its three colors meet every pair drawn from a four-color palette. The stronger encoding appends one clause per pair. Both kernels check the general implication and the 120 ordered clauses emitted for the Moser spindle. Removing the premise that the listed triples are triangles causes statement comparison to reject the proof. [Triangle theorem](../../docs/examples/lean-graph-coloring/TriangleColors.lean) · [Proof](triangle/receipt.json) · [Changed premise](triangle/control.json)

On the same 24 cases, the stronger encoding gives two checked witnesses on edits that timed out in both earlier runs. The other 22 cases reached their time caps. [Frozen stronger comparison](triangle-search-plan.json) · [Results](matched-colorings/triangles-score.json)

## Offline replay

Build the [pinned proof images](README.md#offline-replay), then generate and replay the two files from this checkout.

```powershell
$root = (Get-Location).Path
$src = (New-Item -ItemType Directory .truth-harness/coloring-normalization-source).FullName
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --mount "type=bind,src=$root,dst=/source,readonly" --mount "type=bind,src=$src,dst=/evidence" --entrypoint node truth-harness:sorting-solver /source/evidence/graph-coloring/normalization-proof.mjs /evidence
$packet = '.truth-harness/coloring-normalization-proof'
./tools/lean-export-proof.ps1 -Challenge "$src/challenge.lean" -Solution "$src/solution.lean" -Theorem graph_normalization -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$src/challenge.lean" -Theorem graph_normalization -Packet $packet
```

Use `badChallenge.lean` and a fresh packet directory to replay rejection of the weakened premise.

Use `triangle-proof.mjs` with a fresh directory and theorem `triangle_clauses` to replay the stronger encoding.
