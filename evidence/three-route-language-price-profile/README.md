# Reuse an exact spectrum when one signed arc price changes

On two frozen 120-vertex graphs, ten different local prices share one checked block profile. The optima are **−100** and **−94**, with **1,024** feasible triples at each optimum. The plain ordered check, the shared profile, and a direct whole-graph frontier emit identical certificates. Both kernels also check the two full canonical graphs. [Frozen inputs and predicted costs](suite.json) · [Exact replay and kernel receipts](scored.json)

A vertex-disjoint triple uses the marked physical arc at most once. If the sum of absolute costs of the remaining arcs is (M), its unmarked cost lies in ([-M,M]). Giving the marked arc the temporary cost (2M+1) puts triples using the arc in a separate interval. The verifier decodes that bit, substitutes each block's actual signed fee, and adds multiplicities when cost buckets merge. Lean and NanoDa replay this arithmetic for arbitrary integer fees. The separation uses the same place-value principle as Kronecker substitution. [Signed decoding theorem](../../docs/examples/lean-three-route-wire/MarkedPrice.lean) · [Harvey, Kronecker substitution](https://arxiv.org/abs/0712.4046)

| At the optimum cutoff | Plain block replays | Shared block replays | Plain block coefficient updates | Shared block coefficient updates | Repriced terms | Suffix probes | Convolution products |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Reset then increment, optimum −100 | 10 | 1 | 970 | 97 | 70 | 272 | 70 |
| Increment then reset, optimum −94 | 10 | 1 | 970 | 97 | 70 | 284 | 70 |

Each replay also adds one output coefficient. The direct frontier uses 594 and 2,072 coefficient updates. The table reports distinct operation types. Fees include negative values and integers above (2^{53}). The cutoff below either optimum has no convolution products. Changing a second arc price in a block disables marked profile sharing for that group and still gives the direct certificate.

The first full 120-vertex proof export exceeded available memory. The released proof checks each restricted graph and bridge plan in a separate obligation and composes them. Both solution exports are below 13 MB and run under the existing proof limits. The kernels establish the graph optima and tag arithmetic. Counts and the JavaScript implementation have separate exact replay. [Export measurements](admission-metrics.json)

## Replay

```powershell
docker build --target dev -t truth-harness:price-profile .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:price-profile node evidence/three-route-language-price-profile/replay.mjs
```

Use `--ordered --price-profiles --at-most N` with `tools/three-route-language-series.mjs` for a canonical query. These commands generate the source pair for the [pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). Use a case ID or `encoding` to replay the arithmetic.

```powershell
$e = 'evidence/three-route-language-price-profile'
$p = '.truth-harness/proofs/price-profile'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:price-profile node "$e/replay.mjs" --proof ten-block-marked-fare-base | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
