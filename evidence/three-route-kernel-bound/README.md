# Kernel-check an optimum for a concrete masked DAG

Lean and NanoDa accept an optimum of **−10** for the exact canonical graph and witness bytes. The graph has two shared gates with separate prices. An edited gate cost changes the optimum to **−11**. Both kernels accept the edited proof, and the comparator rejects the original proof against the edited trusted statement. The complete frontier and an exhaustive oracle independently agree on the feasible spectra. [Frozen problem and edit](suite.json) · [Original query](query.json) · [Original witness](witness.json) · [Accepted and rejected receipts](scored.json)

An independently validated witness supplies the upper bound. The preparer adds the supplied nonnegative arrival price to every owned edge entering a priced vertex, then computes a shortest-path potential for each commodity. The theorem checks every owned edge inequality. It sums them along any admissible path and uses vertex disjointness to charge each priced vertex at most once. The sum of the three target potentials minus the total price is a lower bound on every feasible triple.

| Price hints | Checked lower bound | Witness upper bound |
| --- | ---: | ---: |
| Empty price list | −15 | −10 |
| Price 3 at vertex 3 | −12 | −10 |
| Price 2 at vertex 5 | −13 | −10 |
| Both prices | −10 | −10 |

The proof checks membership of every witness arc under its commodity's mask. It proves the witness cost and the bound for all triples in the same typed graph. Its encoding equalities bind the complete query and witness texts. The proof checks the equality of small serialization fragments and joins them into the original bytes. Comparing the whole string during compilation reached the 1 GiB memory cap on the 57-vertex graph. The fragment proof replays that optimum **−8** and its **30-arc** witness under the same limits. Its solution export is **6,715,452 bytes** and regenerates from the canonical inputs. [Typed model](../../docs/examples/lean-three-route-wire/Model.lean) · [57-vertex query](holdout-query.json) · [Accepted transfer receipt](holdout-kernel-receipt.json)

A stale price digest, invalid witness cost, duplicate price location, and noncanonical query all reject. Price schedules that leave a gap yield the two interval endpoints. Exact executable replay supplies the route counts and independently checks the proof preparer's source bindings. The proof itself establishes the optimum, with exact multiplicity checked by the separate spectrum. [Controls and independent counts](scored.json)

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-kernel .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-kernel node evidence/three-route-kernel-bound/replay.mjs
```

The preparer accepts a canonical signed spectrum query, a canonical three-route witness, and a price hint packet. Canonical inputs use compact JSON followed by one LF. Use the key order in the published inputs. A price packet uses `truth-harness.three-route-vertex-prices.v0`, the exact query SHA-256, and a `prices` array of `[vertex, "amount"]` entries. It accepts unique vertices and nonnegative decimal amounts. [Price packet](prices.json)

Prepare and replay all three groups with the pinned [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). Use a new proof packet directory on each fresh admission.

```powershell
$e = 'evidence/three-route-kernel-bound'
$root = '.truth-harness/proofs/three-route-wire'
New-Item -ItemType Directory -Force -Path $root | Out-Null
foreach ($variant in @('original', 'edited', 'holdout')) {
  $prefix = if ($variant -eq 'original') { '' } else { "$variant-" }
  $bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-kernel node tools/three-route-kernel-input.mjs "$e/$($prefix)query.json" "$e/$($prefix)witness.json" "$e/$($prefix)prices.json" | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0 -or $bundle.status -ne 'prepared') { throw 'Expected matching bounds' }
  $challenge = "$root/$variant-Challenge.lean"
  $solution = "$root/$variant-Solution.lean"
  Set-Content -LiteralPath $challenge -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
  Set-Content -LiteralPath $solution -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
  ./tools/lean-export-proof.ps1 -Challenge $challenge -Solution $solution -Theorem three_wire_optimum -Packet "$root/$variant"
  ./tools/lean-export-proof.ps1 -Replay -Challenge $challenge -Theorem three_wire_optimum -Packet "$root/$variant"
}
```

The transplant control submits `original-Solution.lean` against `edited-Challenge.lean` and expects the comparison stage to reject with exit 1 and emit no admission packet. The follow-up discovers prices for all three examples and checks a case beyond vertex pricing. [Price discovery and the finite gap](../three-route-price-discovery/README.md)
