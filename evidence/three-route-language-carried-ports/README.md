# Carry a physical destination across a skipped routing block

A signed shortcut jumps over one block and enters a shared gate two blocks ahead. While its route is in transit, the gate still has to be reserved. In the 117-vertex graph, both kernels prove the optimum **−31**. A submitted triple at **−32** uses the future gate twice and fails capacity checking. The exact frontier and carried-port verifier agree on **512** optimal triples. [Frozen cases and expected outcomes](suite.json) · [Exact and kernel replay](scored.json)

| Graph | Without shortcut | With shortcut | Optima | Direct coefficient updates | Block updates | Crossing checks | Suffix probes | Convolution products |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 65 vertices | −8 | −22 | 64 | 805 | 477 | 102 | 198 | 132 |
| 117 vertices | −14 | −31 | 512 | 6,341 | 477 | 216 | 426 | 158 |

The carried verifier uses six local replays and tests another twelve in-transit crossing products on each graph. The wider case keeps one pending forward coefficient at the optimum cap. The 65-vertex case uses more counted operations than the direct frontier. The cutoff immediately below either optimum stops before convolution.

A lane that skips a block carries its destination and language state. Its shortcut cost is charged when the arc is selected. The next cut checks new destinations against those still in transit. Exact controls distinguish two shortcuts that target the same gate from two that can coexist. A nine-vertex graph with all three lanes in transit through an empty block returns the unique optimum **−3**. [Frozen transit controls](transit-controls.json)

The formal model splits an active route at its actual crossing and passes an inactive route through the cut without a new arc or charge. This proves coverage of the sparse table. The kernels check the entire canonical graph and witness in both large cases. Omitting a still-carried destination fails export and writes no receipt. The runtime multiplicities have independent exact replay, and a follow-up checks the tight transition count in both kernels. [Typed transit rules](../../docs/examples/lean-three-route-wire/RegularTransit.lean) · [Omitted destination control](admission-metrics.json) · [Tight counts and seeded audit](../three-route-language-tight-counts/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:carried-ports .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:carried-ports node evidence/three-route-language-carried-ports/replay.mjs
```

The `replayThreeRouteMultiSeries` function accepts `allowSkips: true`. The evidence script accepts `--input nine-block-carried-gate` to emit the canonical query, cuts and witness. For a kernel replay, use the [pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The 65-vertex case accepts `--missing-carried-port` after its ID to reproduce the omitted destination.

```powershell
$e = 'evidence/three-route-language-carried-ports'
$p = '.truth-harness/proofs/carried-ports'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:carried-ports node "$e/replay.mjs" --proof nine-block-carried-gate | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
