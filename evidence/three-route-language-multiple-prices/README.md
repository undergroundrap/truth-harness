# Reuse one block profile under several exact signed prices

Ten repeated blocks vary the first and second lanes' private fallback prices independently. The 120-vertex optima are **−9,007,199,254,741,037** and **−9,007,199,254,741,034**, with **1,024** optima for each bridge order. The direct frontier, single-mark limit, and two-mark replay emit identical exact certificates. Both kernels check the canonical graphs. [Frozen inputs and derivation](suite.json) · [Proof and replay records](scored.json)

Each marked physical arc is used at most once by a feasible triple. Assign its bridge-free local tag to a different power of two times a common stride. The stride exceeds the full range of unmarked signed costs. Euclidean division recovers which marked arcs were used and the original unmarked cost. Substituting a block's actual fees then preserves exact multiplicities. Lean and NanoDa check the centered quotient and residual identity. [Signed arithmetic proof](../../docs/examples/lean-three-route-wire/MixedPrice.lean)

| At the optimum cutoff | Direct coefficient updates | Single-mark limit block updates | Two-mark block updates | Repriced terms | Suffix probes | Convolution products |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Reset then increment | 878 | 970 | 97 | 70 | 272 | 70 |
| Increment then reset | 3,385 | 970 | 97 | 70 | 284 | 70 |

The two-mark mode replays one block profile in each case, compared with ten under the single-mark limit. Both modes also add one output coefficient. The third-fee control falls back to plain blocks and reproduces the direct certificate. A separate 24-vertex control makes both marked arcs optimal in the same block and matches the entire direct spectrum, with four optima at **−14**. [Both markers used](both-marks-control.json)

The API supports a bounded marker count up to four. The scored holdouts exercise two independent prices. Kernel results cover the arithmetic and concrete optima. Spectrum multiplicities and the implementation have independent exact replay.

## Replay

```powershell
docker build --target dev -t truth-harness:multiple-prices .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:multiple-prices node evidence/three-route-language-multiple-prices/replay.mjs
```

Use `--ordered --price-profiles --price-profile-limit 2 --at-most N` with `tools/three-route-language-series.mjs` to check a canonical query. Use a case ID or `encoding` to regenerate sources for the [pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-language-multiple-prices'
$p = '.truth-harness/proofs/multiple-prices'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:multiple-prices node "$e/replay.mjs" --proof two-changing-fees-increment-then-reset | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
