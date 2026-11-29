# Reuse vertex prices to prune language-constrained routing

The frozen 71-vertex case changes how much each route saves by using the shared gate. The optimum is **−2**, with one optimal triple. The same gate price of **9** used in the earlier case closes the new typed optimum in both kernels. The wider graph has **1,048,576** feasible triples. The cutoff of **0** keeps 172 of them in three cost terms. [Frozen case](suite.json) · [Replay results](scored.json) · [Typed optimum receipt](kernel-receipt.json)

| Cutoff of 0 | Coefficient updates | Peak pending coefficients | Certificate bytes |
| --- | ---: | ---: | ---: |
| Full collision spectrum | 2,454 | 92 | 888 |
| Disjoint spectrum | 2,214 | 92 | 223 |
| Disjoint spectrum with price guidance | 434 | 12 | 223 |

The two disjoint-only runs produce byte-identical certificates. The guided certificate replays even when the price hint is omitted. For a cutoff of **−3**, the guided root bound rejects every completion before expanding a state. The unpriced run visits **287** successor bundles. Each run still builds the accepted-suffix table. [Measured work](scored.json)

## The remaining capacity budget

The disjoint frontier abandons any partial triple with two active routes at the same physical vertex. At a live state, the remaining accepting suffixes pay arrival fees. Every future arrival lies strictly after the smallest active vertex, and physical capacity excludes every currently occupied vertex. Each remaining charge can be paid at most once. The sum of priced suffix minima, less the eligible fee budget, is therefore a lower bound on the remaining original cost. Adding the original prefix cost gives the cutoff check. [Soundness theorem](../../docs/examples/lean-three-route-wire/RegularSuffix.lean) · [Dual-kernel receipt](kernel-budget-receipt.json)

The verifier checks query binding, price shape and nonnegativity. It recomputes priced suffix minima and compares its counts with an independent binomial spectrum. Replays with charges on a source and on an unused vertex preserve the result. The wrong count, stale prices, and wrong evidence mode fail explicitly. The kernel lemma proves the pruning implication under the stated suffix and capacity assumptions. The JavaScript frontier and its traversal are checked by exact replay and controls. This case continues the earlier language problem and leaves the distinct-problem tally unchanged.

## Replay

```powershell
docker build --target dev -t truth-harness:route-prices .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:route-prices node evidence/three-route-language-priced-cutoff/replay.mjs
```

```text
node tools/three-route-language.mjs --disjoint --at-most 0 --prices prices.json query.json
```

Regenerate the concrete optimum with the [language proof commands](../three-route-language/README.md#replay) using this directory's inputs. To check the general cutoff lemma, combine the sources below, then use the same pinned proof image. [Pinned proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof)

```powershell
$p = '.truth-harness/proofs/priced-cutoff'
$m = 'docs/examples/lean-three-route-wire'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$model = (Get-Content "$m/Model.lean" -Raw).Replace("`r`n", "`n").TrimEnd()
$lemma = (Get-Content "$m/RegularSuffix.lean" -Raw).Replace("`r`n", "`n").TrimEnd()
$solution = $model + "`n`n" + $lemma + "`n"
$body = $solution.IndexOf(' := by', $solution.IndexOf('theorem rw_frontier_cutoff_sound'))
Set-Content "$p/Challenge.lean" -Value ($solution.Substring(0, $body) + " := by`n  sorry`n") -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $solution -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem rw_frontier_cutoff_sound -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem rw_frontier_cutoff_sound -Packet "$p/receipt"
```
