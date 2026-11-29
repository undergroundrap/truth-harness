# Check a residue-conditioned suffix table on eight distinct routing blocks

Eight signed parity blocks now assign different costs to the second commodity's private fallback. A frozen 96-vertex case has exact optimum **1** with **768** optimal triples. The scalar floor is **−14**. A backwards table conditions every suffix bound on the three automata's current residues and closes the root at **1**. The table's optimum replays in Lean and NanoDa. [Frozen input](suite.json) · [Exact replay](scored.json) · [Kernel receipt](kernel-receipt.json)

| At most 1 | Local coefficient updates | Suffix state trials | Convolution products | Peak convolution coefficients |
| --- | ---: | ---: | ---: | ---: |
| Scalar suffix guide | 776 | 0 | 1,463 | 36 |
| Residue-conditioned guide | 776 | 1,162 | 70 | 2 |

Both guides emit the same **200-byte** certificate. The residue guide additionally stores **192** finite suffix cells. At a cap of **0** it prunes at the root, while the scalar guide attempts **1,316** products. The direct disjoint frontier uses 983 and 719 coefficient updates at the two caps. The measurements record these operations separately. The residue table supplies a checked optimum in addition to guiding coefficient counting. [Work and certificate comparisons](scored.json)

### Frozen prediction refuted

Changing the first lane's first bridge to the fallback symbol was predicted to give optimum **0**, using five first-lane fallbacks. The edited word also admits **eight** first-lane fallbacks. The eight locally cheapest triples now concatenate legally and cost **−14**. The independent oracle, the direct frontier, the explicit witness, and the edited finite-state table all reproduce that result. The cap of **0** retains 256 triples at each of **−14** and **0**. [Original prediction](bridge-prediction.json) · [Edited graph](bridge-query.json) · [Edited table receipt](bridge-kernel-receipt.json)

### What the kernels check

Each local profile supplies the cheapest cost of a residue transition. The terminal row encodes accepted residues, bridge labels, and bridge cost. The checker verifies all Bellman rows over the 27 states, and the proof establishes that a legal transition sequence attains the stated optimum and that every legal sequence costs at least that much. Changing the root entry from **1** to **0** fails the check. The graph-to-profile computation and complete counts have independent exact replay. A follow-up proves the canonical graph optima and the graph-to-table binding in both kernels. [Soundness rules](../../docs/examples/lean-three-route-wire/RegularMinPlus.lean) · [Corrupted table control](corrupted-table-control.json) · [Full graph proof](../three-route-language-graph-proof/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:residue-bound .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:residue-bound node evidence/three-route-language-residue-bound/replay.mjs
```

The series tool accepts `--residue-bound --at-most 1` before the input path. For the concrete formal replay, use the following commands with the pinned [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The edited case uses `bridge-table.json` and expected optimum `-14`.

```powershell
$e = 'evidence/three-route-language-residue-bound'
$p = '.truth-harness/proofs/residue-bound'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:residue-bound node "$e/prepare-proof.mjs" "$e/table.json" 1 docs/examples/lean-three-route-wire/RegularMinPlus.lean | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
