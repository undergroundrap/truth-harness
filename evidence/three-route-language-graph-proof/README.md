# Check a separator table against the full signed routing graph

Lean and NanoDa independently check the canonical labeled graph, the language and physical-capacity constraints, a feasible triple, and a matching lower bound. The experiment reuses three previously frozen inputs. [Source inputs and expected outcomes](suite.json) · [Exact replay and kernel receipts](scored.json)

| Canonical input | Optimum | Exact count at the optimum | Local path triples checked | Local disjoint triples |
| --- | ---: | ---: | ---: | ---: |
| [48 vertices](../three-route-language-series/query.json) | 5 | 192 | 108 | 52 |
| [96 vertices](../three-route-language-residue-bound/query.json) | 1 | 768 | 216 | 104 |
| [96 vertices, edited bridge](../three-route-language-residue-bound/bridge-query.json) | −14 | 256 | 216 | 104 |

The proof checks each block's owned paths and filters their triples by physical vertex occupancy. It then reuses the resulting labeled words for the 27 combinations of automaton states. The 96-vertex table has nine layers and tests 2,158 finite min-plus candidates. Enumerating all independent full-route triples before applying physical capacity or languages would produce 282,429,536,481 products. The direct whole-graph frontier separately replays the exact counts at the optimum and the empty cutoff just below it. [Graph theorem](../../docs/examples/lean-three-route-wire/RegularGraph.lean) · [Exact cutoff receipts](scored.json)

At each separator the proof checks one mandatory owned crossing per commodity, applies the bridge label to that commodity's actual state, and charges its signed cost once. Every typed feasible triple reaches a table sequence with the same cost. A witness checked against the original graph attains the table's bound. The theorem covers the optimum. Multiplicities and the JavaScript decision procedure have independent exact replay.

The first larger export repeatedly evaluated route enumerations and ran out of memory. The released proof checks the local word lists once, verifies the Bellman rows in groups of three states, and uses kernel reduction for those checks. Both kernels run under the existing memory, timeout and export limits. The corrupted Bellman root fails during export. Transplanting the original 96-vertex proof against the edited trusted statement fails comparison. A nonmandatory cut fails the preparer. [Measured exports and rejection stages](admission-metrics.json)

## Replay

```powershell
docker build --target dev -t truth-harness:graph-proof .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:graph-proof node evidence/three-route-language-graph-proof/replay.mjs
```

Generate the source pair and run the existing [pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) to replay the kernels. Each case in [the suite](suite.json) specifies the query, witness and separator cuts.

```powershell
$e = 'evidence/three-route-language-graph-proof'
$q = 'evidence/three-route-language-residue-bound/query.json'
$p = '.truth-harness/proofs/language-graph-96'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:graph-proof node "$e/prepare-proof.mjs" $q "$e/witness-96.json" '[11,23,35,47,59,71,83]' | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```

For the corrupted-root control, generate the 48-vertex sources with `--corrupt-root` and submit them to a new packet path. For the transplant, use the original 96-vertex solution with the edited case's challenge.
