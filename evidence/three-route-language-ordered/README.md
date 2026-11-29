# Preserve bridge order in regular-language routing

Swapping a reset and an increment keeps the totals of every bridge label and changes the optimal routes. The frozen 48-vertex pair moves from **−6** to **−3**. The 96-vertex holdout, with eight different block costs and a second lane constrained modulo three, moves from **−14** to **−8**. Lean and NanoDa check all four canonical graphs and witnesses. [Frozen small case](suite.json) · [Frozen holdout](wide-suite.json) · [Results and receipts](scored.json)

The cyclic verifier correctly refuses the reset automata. The ordered mode summarizes each local path word by the transformation it induces on initial states. It applies a block transformation, then the actual one-letter bridge transition, in graph order. It checks physical disjointness in each block. Automata that accept every state can use a single state, and the suffix search only visits boundary states reachable from the initial tuple. [Pin, transition monoids of deterministic automata](https://www.irif.fr/~jep/PDF/MPRI/MPRI.pdf)

| Case at its optimum cutoff | Optima | Direct coefficient updates | Ordered block updates | Ordered suffix probes | Ordered convolution products |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 vertices, reset then increment | 16 | 109 | 97 | 12 | 28 |
| 48 vertices, increment then reset | 16 | 390 | 97 | 14 | 28 |
| 96 vertices, reset then increment | 256 | 245 | 776 | 200 | 56 |
| 96 vertices, increment then reset | 256 | 835 | 776 | 212 | 56 |

Each ordered replay emits the same certificate as the direct frontier, including its exact multiplicities. The ordered method uses fewer counted operations on the smaller edited case. The direct frontier does less work on both wider cases, where the eight different prices require separate block replays. The reordered graph rejects the preceding witness even after its digest is rebound. The cyclic overlap control keeps the old certificate, and a transition monoid larger than 16 maps reports a resource limit. [Exact comparisons](scored.json)

The kernels check the optimum on each original three-state graph. The ordered implementation and exact multiplicities have independent exact replay.

## Replay

```powershell
docker build --target dev -t truth-harness:ordered-language .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ordered-language node evidence/three-route-language-ordered/replay.mjs
```

Use `--ordered --at-most N` with `tools/three-route-language-series.mjs` for a canonical query. To replay the concrete proofs, generate the trusted statement and solution for any frozen case ID and use the existing [Lean and NanoDa lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-language-ordered'
$p = '.truth-harness/proofs/ordered-language'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ordered-language node "$e/replay.mjs" --proof wide-increment-then-reset | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
