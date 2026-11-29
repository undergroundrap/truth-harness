# Check complete multi-port graph optima with a sparse suffix proof

Lean and NanoDa replay the complete canonical graph, attaining witness, and minimum cost for the two frozen shared-gate cases. The 52-vertex optimum is **−5** and the 117-vertex optimum is **−14**. The direct frontier separately reproduces the exact multiplicities of **48** and **14,336**. [Original frozen cases and witnesses](../three-route-language-multiple-crossings/README.md) · [Proof receipts and exact replay](scored.json)

The proof first maps every feasible graph route triple into a sequence of crossing choices, checking the actual ports, automaton steps and signed edge charges. It checks upper feasibility against the original languages. For the lower bound it relaxes the languages of the last two lanes, with a theorem that preserves every original feasible triple. The same optimum remains attainable under the original constraints.

The suffix table lists only the boundary states needed from the root. Every outgoing move of every listed entry must have a successor cell. The data distinguish a present cell whose suffix is infeasible from a missing cell. The checker proves the Bellman inequality on every covered move, and its induction yields the root floor for every feasible route triple. Deleting a reachable successor in the 52-vertex proof fails the export before a receipt is written. [Sparse soundness theorem](../../docs/examples/lean-three-route-wire/RegularSparse.lean) · [Rejected omission](admission-metrics.json)

| Graph | Listed state counts by layer | Local route tuple checks in the proof preparer | Successor checks in the proof preparer | Solution export bytes |
| --- | --- | ---: | ---: | ---: |
| 52 vertices | 1, 6, 9, 9, 1 | 270 | 663 | 12,291,733 |
| 117 vertices | 1, 6, 9, 9, 9, 9, 9, 9, 9, 1 | 675 | 2,418 | 12,614,361 |

The table preparer supplies hints. The kernels replay the sparse inequalities against graph-derived moves. The exact frontier supplies the counts. A follow-up applies the method to arcs that skip whole blocks. Wider automata remain open in this proof lane. [Carried-port proof](../three-route-language-carried-ports/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:sparse-crossings .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:sparse-crossings node evidence/three-route-language-sparse-crossings/replay.mjs
```

Choose a frozen case ID to regenerate the files for the [pinned Lean and NanoDa lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). Add `--missing-cell` with the four-block ID to reproduce the negative control.

```powershell
$e = 'evidence/three-route-language-sparse-crossings'
$p = '.truth-harness/proofs/sparse-crossings'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:sparse-crossings node "$e/replay.mjs" --proof nine-block-shared-alternative-gate | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
