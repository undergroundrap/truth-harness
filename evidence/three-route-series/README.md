# Compose signed route optima across mandatory bridges

Each of four blocks has a parity bottleneck and a checked optimum. Between neighboring blocks, each commodity has exactly one allowed crossing arc. These mandatory arcs let the checker solve the blocks separately and add the signed bridge costs. Both kernels accept the complete 48-vertex optima **−6** and **624**, using twelve local bounds in each proof. A flat product of the same three branch choices per block has **81** combinations. [Frozen repeated case](suite.json) · [Frozen distinct holdout](holdout-suite.json) · [Replay results](scored.json)

| Case | Full recurrence updates | Independent joint frontier updates | Composed updates | Local spectrum runs | Certificate bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four equal blocks | 121,643 | 77,548 | 3,203 | 1 | 13,268 |
| Four blocks with distinct signed costs | 121,643 | 77,548 | 3,827 | 4 | 14,542 |

All three methods reproduce the independent, first-collision and disjoint spectra. Both graphs have **531,441** independent triples, **28,561** feasible triples and **16** optima. The composed counts include local recurrence and convolution updates. The largest individual block retains 124 working coefficients, and the largest convolution row has 49 terms. The composition also retains local spectra and accumulated products. Each case emits the same certificate bytes as the corresponding full recurrence. [Work and certificate digests](scored.json)

## What makes the decomposition valid

For a separator at a topological threshold, all three pairs straddle it and each commodity has exactly one owned crossing arc. Consecutive separators place a bridge's two endpoints in adjacent blocks. Every complete route therefore decomposes into local routes and the fixed bridges. Local physical disjointness suffices globally because different blocks have disjoint vertex ranges. A shared bridge endpoint still belongs to its block and counts toward its physical occupancy.

Independent and disjoint spectra convolve over the blocks with the signed bridge sum added once. A first collision in block \(j\) combines disjoint prefixes, the first-collision spectrum in \(j\), and independent suffixes. These counts retain the original first physical vertex and commodity mask. The bridges individually exceed the JavaScript safe-integer range in two lanes. The checker uses integers throughout. [Exact composition](../../tools/three-route-series.mjs)

The typed proof splits each full route at its unique bridge. Kernel checks establish the full crossing-arc lists, both local route triples, their lower bounds, and the signed sum against the global canonical witness. The four distinct blocks reuse the checked price values after binding them to their own query bytes. An unmodified earlier packet is rejected on a shifted block. An extra bypass fails the uniqueness check and changes the flat optimum to **−9007199254741144**. A changed bridge mask and a one-term resource budget also fail their checks. [Typed separator lemma](../../docs/examples/lean-three-route-wire/Series.lean) · [Repeated case receipt](kernel-receipt.json) · [Distinct case receipt](holdout-kernel-receipt.json)

## Replay

```powershell
docker build --target dev -t truth-harness:route-series .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:route-series node evidence/three-route-series/replay.mjs
```

Regenerate and check a typed proof. Set `$prefix = 'holdout-'` for the distinct-cost case. The pinned image setup is in the [Lean proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-series'
$p = '.truth-harness/proofs/route-series'
$prefix = ''
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:route-series node tools/three-route-series-optimum.mjs "$e/${prefix}query.json" "$e/${prefix}witness.json" "$e/${prefix}series-prices.json" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $bundle.status -ne 'prepared') { throw 'Expected matching bounds' }
Set-Content -LiteralPath "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem three_wire_series_optimum -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem three_wire_series_optimum -Packet "$p/receipt"
```

The kernel receipt establishes each optimum. The spectrum convolution is checked by exact replay and the independent frontier. Both graphs extend the earlier parity case and leave the distinct-problem tally unchanged. General separators with several viable ports need compatibility checks across blocks.
