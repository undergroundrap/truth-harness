# Prove a masked optimum by covering one complete cut

The original parity graph has optimum **0** and a vertex-price ceiling of **−1**. The source cut gives three conditioned lower bounds **3, 3, 0**. Both kernels accept the minimum as a bound on every feasible triple of the original graph. The accepted witness meets it. [Frozen source cut](source-suite.json) · [Source cut prices](cut-prices.json) · [Accepted proof receipt](kernel-receipt.json)

## An interior cut after a signed prefix

The fresh 14-vertex case puts two possible prefixes before the same parity choices. One prefix pays **9,007,199,254,741,093** and receives the corresponding refund on its crossing arc. The second prefix costs zero. Both can reach the same three destinations from different origins. The exact spectrum counts **54** independent triples, **26** feasible triples, and **four** optima at **0**. [Frozen construction](later-suite.json) · [Canonical graph](later-query.json) · [Witness bytes](later-witness.json)

The first cut separates the paid and free prefixes. Each of its two branches retains the parity obstruction. A lifted mixture independently caps all vertex-price bounds at **−1** in each branch. The interior cut separates six crossing arcs, three from each origin. Reusing the source prices with renumbered vertices yields lower bounds **3, 3, 3, 3, 0, 0**. Lean and NanoDa replay the exact graph and witness at **0**. [Interior cut prices](later-cut-prices.json) · [Accepted interior proof](later-kernel-receipt.json) · [Exact comparison](scored.json)

## Why the branch bounds compose

The threshold must lie between the first commodity's source and target. Every legal path for that commodity crosses it on one owned arc. Strict topological order ensures that later arcs stay above the threshold. The theorem checks every possible crossing in the typed graph and uses a separate set of vertex prices for each branch. Only the first commodity's mask is restricted at competing crossing arcs. Other commodities keep their own masks.

In each branch, the proof telescopes the corresponding edge inequalities along the actual triple. Vertex disjointness bounds the sum of arrival prices, and the minimum branch bound applies to every triple. The proof also checks exact canonical serialization, every arc of the witness, and its signed cost. The same code handles the source and the interior cut. [Typed cut extension](../../docs/examples/lean-three-route-wire/CutSplit.lean) · [Prior crossing theorem](../three-route-cut-witness/kernel-crossing-receipt.json)

The independent joint frontier and exhaustive oracle agree on every root and branch spectrum. Adding the branches recovers the entire root independent and feasible spectra. Omitting a fallback, omitting a crossing origin, duplicating a branch, and choosing an inactive cut all reject. A weaker price hint preserves an open interval. The earlier problems carry these continuations without adding tally entries. [Controls and exact counts](scored.json)

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-cut-optimum .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-cut-optimum node evidence/three-route-cut-optimum/replay.mjs
```

The preparer accepts a canonical query, an independently checked witness, and a cut-price packet. The packet has a query digest, the threshold `cut`, and one `[from, to, prices]` entry for every owned crossing arc of commodity 0. Each price is a nonnegative decimal arrival charge at a named vertex. [Cut-price packet](later-cut-prices.json)

For the original graph use the [earlier query](../three-route-price-discovery/query.json) and [witness](../three-route-price-discovery/witness.json) with [its cut-price packet](cut-prices.json). For the interior example run the following and use the pinned [Lean proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-cut-optimum'
$proof = '.truth-harness/proofs/interior-cut'
New-Item -ItemType Directory -Force -Path $proof | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-cut-optimum node tools/three-route-cut-optimum.mjs "$e/later-query.json" "$e/later-witness.json" "$e/later-cut-prices.json" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $bundle.status -ne 'prepared') { throw 'Expected matching bounds' }
Set-Content -LiteralPath "$proof/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath "$proof/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$proof/Challenge.lean" -Solution "$proof/Solution.lean" -Theorem three_wire_cut_optimum -Packet "$proof/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$proof/Challenge.lean" -Theorem three_wire_cut_optimum -Packet "$proof/receipt"
```

The proof interface covers one cut of the first commodity. A checked mixture can guide the search to a useful cut. Composing nested cuts remains open. [Guided cut search](../three-route-cut-discovery/README.md)
