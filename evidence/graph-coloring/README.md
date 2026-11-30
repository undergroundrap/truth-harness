# Exact SAT certificates for graph coloring

Lean and NanoDa independently establish that the complete graph on four vertices and the abstract Moser spindle each have chromatic number four. The [frozen plan](plan.json) assigns the first graph to development and the spindle to transfer. The [implementation commit](https://github.com/undergroundrap/truth-harness/commit/8763a71943bafa81fd33ca4a3f61d522348cda81) precedes the first held-out solver run. Both cases use the existing chronological RUP checker. [Moser and Moser's construction](https://doi.org/10.1017/S0008439500025765)

## From a graph to the solver formula

The graph uses zero-based vertex IDs and an ordered edge list. A variable represents a vertex and a color. Each vertex clause allows at least one color. For every edge and color, a two-literal negative clause prevents both endpoints from choosing that color. The formal model proves equisatisfiability for general finite edge lists and palettes. A proper coloring satisfies the encoding. From any satisfying assignment, selecting one allowed color at each vertex gives a proper coloring because adjacent vertices have disjoint allowed sets. [Graph-to-CNF theorem](../../docs/examples/lean-graph-coloring/ColoringCNF.lean)

For each case, the proof establishes equality between the ordered clauses parsed from DIMACS and the formal graph encoding. It then derives the lower bound from the original LRAT and checks a four-color witness. The bounded parser supplies the parsed clauses and trace to the kernel proof. The claims concern the labeled abstract graphs.

| Frozen graph | Variables | Ordered clauses | RUP additions | Joined export | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| [Complete graph on four vertices](complete-four/receipt.json) | 12 | 22 | 15 | 3,555,766 bytes | Both kernels accepted |
| [Moser spindle](moser-spindle/receipt.json) | 21 | 40 | 30 | 3,582,014 bytes | Both kernels accepted |

Removing edge `(1,2)` from the spindle gives a proper three-coloring. Reusing the original DIMACS and proof on the edited graph fails the ordered formula equality. Replacing the first hint on the final empty clause by its own ID fails LRAT import. The corresponding forward reference injected into the generated RUP steps also fails Lean reduction. [Frozen control outcomes](controls.json) · [Receipt comparison](scored.json)

The same graph encoding binds the full 9,241-clause G449 formula in both kernels. The exact geometry checker reconstructs the graph and checks the published five-color witness. A separate theorem verifies color exclusivity and triangle anchors, which can be applied to a four-color search under explicit hypotheses. [G449](g449/README.md) · [Palette normalization](normalization.md) · [Frozen 447-vertex search](research-plan.json)

## Check the original DIMACS bytes

For each small graph, a second proof runs the ASCII DIMACS parser in the kernel and equates its exact ordered output with the graph encoding. The statement also carries the original RUP lower bound and the matching four-color witness. The parser checks the header counts, signed literal bounds, and a terminating zero on each clause. LRAT import supplies the proof records for the existing chronological RUP checker. [Parser](../../docs/examples/lean-graph-coloring/DimacsAscii.lean)

The complete four-vertex graph exports **3,694,555 bytes**, and the Moser spindle exports **3,724,624 bytes**. Changing a single digit in the first vertex clause of the former causes the exact parser equality to fail in Lean. [Four-vertex receipt](dimacs/complete-four/receipt.json) · [Moser receipt](dimacs/moser-spindle/receipt.json) · [Changed byte](dimacs/control.json)

## Offline replay

Prepare the [pinned SAT and kernel images](../sorting-network/raw-sat/README.md#offline-replay). Run the source generator from the repository root. The proof command compares the generated theorem to the trusted statement and checks its export in fresh Lean and NanoDa containers.

```powershell
$root = (Get-Location).Path
$src = (New-Item -ItemType Directory .truth-harness/coloring-replay-source).FullName
$case = 'moser-spindle'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 2 --memory 1g --memory-swap 1g --pids-limit 64 --mount "type=bind,src=$root,dst=/source,readonly" --mount "type=bind,src=$src,dst=/evidence" --entrypoint node truth-harness:sorting-solver /source/evidence/graph-coloring/replay.mjs --sources $case /evidence
$packet = '.truth-harness/coloring-replay-packet'
./tools/lean-export-proof.ps1 -Challenge "$src/challenge.lean" -Solution "$src/solution.lean" -Theorem chromatic_exact -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$src/challenge.lean" -Theorem chromatic_exact -Packet $packet
```

Use `complete-four` with fresh paths for the development graph. Use `changed-edge` or `corrupted-proof` with fresh paths for the rejection controls. Generate the original solver files with `--solve` in a fresh output directory and compare `query.cnf` and `proof.lrat` to the published files. Running `replay.mjs` with no arguments reproduces the source and recorded receipt comparison.

For the raw byte proof, generate fresh sources with `dimacs-proof.mjs` followed by the case name and output directory, then use theorem `raw_chromatic_exact`. The `changed-byte` case tests the parser binding. [Witness reuse in the 447-vertex neighborhood](research-447.md)
