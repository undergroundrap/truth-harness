# Prove an optimum when every single cut leaves a gap

Two 12-vertex parity blocks are connected in series by three private zero-cost arcs. The signed optimum is **0** and the whole-graph vertex-price bound cannot exceed **−2**. All **21** active topological thresholds leave at least one branch whose price bound cannot exceed **−1**. A complete two-cut proof closes at **0** in Lean and NanoDa. [Frozen inputs and expectations](suite.json) · [Replay results](scored.json)

For a cut in one block, fix that block's already checked feasible triple. Glue it to each of the two earlier relaxed families in the other block. The resulting families take the same crossing arc in the fixed block. Their checked average arrival usage fits capacity one and their average cost is −1. Replaying this argument for each threshold rules out every one-cut price proof on this graph. The two mixtures with both blocks relaxed give the −2 ceiling on the whole graph. [Earlier parity evidence](../three-route-price-discovery/README.md) · [Whole-graph mixture](mixture.json)

The two cuts at **0** and **12** have three choices each. Reusing prices from the earlier single-block proof gives these checked lower bounds.

| First choice | Second choice 1 | Second choice 2 | Second choice 3 |
| --- | ---: | ---: | ---: |
| 1 | 6 | 6 | 3 |
| 2 | 6 | 6 | 3 |
| 3 | 3 | 3 | 0 |

The Lean induction follows the route's actual crossing at each node and applies the priced lower bound under every ancestor crossing condition. It also checks the witness and the canonical graph bytes. The generated proof uses nine paired branches and no solver. The independent joint frontier and exhaustive reference agree on **729** independent triples, **169** feasible triples and **4** optima. Removing the last leaf or substituting another commodity's crossing arc fails preparation. [Query](query.json) · [Witness](witness.json) · [Branch prices](two-cut-prices.json) · [Kernel receipt](kernel-receipt.json)

## Replay

```powershell
docker build --target dev -t truth-harness:serial-cuts .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:serial-cuts node evidence/three-route-serial-cuts/replay.mjs
```

Regenerate the Lean sources and use the pinned [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-serial-cuts'
$p = '.truth-harness/proofs/serial-cuts'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:serial-cuts node tools/three-route-two-cut-optimum.mjs "$e/query.json" "$e/witness.json" "$e/two-cut-prices.json" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $bundle.status -ne 'prepared') { throw 'Expected matching bounds' }
Set-Content -LiteralPath "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem three_wire_two_cut_optimum -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem three_wire_two_cut_optimum -Packet "$p/receipt"
```

The exact two-cut preparation checks prices on the Cartesian product of the crossing choices. The generic kernel lemma allows deeper trees. Mandatory bridges give a smaller proof even across four blocks, and general deeper discovery remains open. This parity continuation leaves the count of distinct problems unchanged. [Series composition](../three-route-series/README.md)
