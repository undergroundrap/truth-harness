# Track physical endpoints when a separator has several owned bridges

Two routes can both have a cheaper bridge and still be unable to use those bridges together. In both frozen cases the alternatives for lanes zero and one end at the same physical vertex. At every cut, three of the four raw crossing tuples have distinct endpoints. The checker carries the selected endpoints and each automaton's state into the next block. [Frozen cases and predictions](suite.json) · [Exact comparisons and formal receipts](scored.json)

| Case | Optimum | Optima | Direct coefficient updates | Block updates | Crossing checks | Suffix probes | Convolution products |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Four blocks, 52 vertices | −5 | 48 | 638 | 390 | 57 | 114 | 106 |
| Nine blocks, 117 vertices | −14 | 14,336 | 14,690 | 390 | 192 | 384 | 625 |

Both widths use four local replays after caching word transformations. The wider case stores at most five pending coefficients in the forward pass. The smaller case uses more counted work than the direct frontier after including crossing and suffix probes. Both emit identical certificates to the whole-graph frontier. The cutoff below the optimum reaches an exact empty result before convolution.

The old mandatory-bridge checker correctly rejects this structure. The witness claiming −7 in the smaller case uses a shared gate twice and fails physical-capacity checking. Requiring both routes to take that gate makes the graph infeasible. An arc that skips a block and a cut above the four-arc per-lane budget each fail their own guards. When a word-transformation monoid is too large, the checker uses the same local verifier with each actual initial state.

Lean and NanoDa check that every feasible triple splits at one owned crossing per lane, that its crossing ports are distinct, and that the split preserves exact signed costs and word state. They also check that erasing a lane's language is a valid lower-bound relaxation. The concrete counts and optimum bounds have independent exact replay. A follow-up uses these lemmas to admit the complete optima in both kernels. [Typed crossing and relaxation lemmas](../../docs/examples/lean-three-route-wire/RegularMulti.lean) · [Full sparse proof](../three-route-language-sparse-crossings/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:multiple-crossings .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:multiple-crossings node evidence/three-route-language-multiple-crossings/replay.mjs
```

The script accepts `--input four-block-shared-alternative-gate` to emit the canonical query, cuts, and witness. The `replayThreeRouteMultiSeries` function takes the serialized query and those cuts.

Replay either supporting theorem with the [pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-language-multiple-crossings'
$p = '.truth-harness/proofs/multiple-crossings'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:multiple-crossings node "$e/replay.mjs" --proof rw_branched_separator_covers | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
