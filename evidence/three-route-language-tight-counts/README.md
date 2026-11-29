# Count tight signed transitions in a checked sparse proof

Lean and NanoDa check **64** graph-derived transition histories at cost **−22** on the 65-vertex carried-port graph and **512** at cost **−31** on the 117-vertex graph. The same costs already have full graph optimum proofs. The direct exact frontier returns the same multiplicities for physical route triples. [Frozen graphs and optimum proofs](../three-route-language-carried-ports/README.md) · [Count receipts](scored.json)

The sparse floor check covers every possible successor from a listed state. A transition can contribute to the count at the bound only when its signed charge plus the successor floor equals the current floor. The count recurrence sums all such successors with their multiplicity. The checker keeps a missing state distinct from a present state with no feasible suffix. Decrementing a positive successor count makes export fail. [Tight-count theorem](../../docs/examples/lean-three-route-wire/RegularCount.lean) · [Rejection control](admission-metrics.json)

Both kernels check four facts used to relate transition histories to physical routes. A threshold uniquely fixes the two vertex fragments. On a canonical graph, a vertex sequence fixes its exact cost and final language state. Erasing an all-accepting automaton preserves the same physical routes. Typed left and right routes join through their actual owned arc. The full graph-wide bijection between counted histories and distinct physical triples remains open. [Route identity lemmas](../../docs/examples/lean-three-route-wire/RegularIdentity.lean)

The seeded exact audit also compares the carried-port and direct frontiers on 160 other signed DAGs with spanning arcs and varied automata. All 480 certificates match across the full spectrum and two cutoffs. The audit finds 431 empty spectra or cutoffs and 49 nonempty ones. [Audit implementation](../three-route-language-carried-ports/audit.mjs)

## Replay

```powershell
docker build --target dev -t truth-harness:tight-counts .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:tight-counts node evidence/three-route-language-tight-counts/replay.mjs
```

Use a frozen case ID to regenerate a proof for the [pinned kernels](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The 65-vertex case accepts `--wrong-count` after its ID. Use `--identity` with a theorem name from the scored record to replay a supporting lemma.

```powershell
$e = 'evidence/three-route-language-tight-counts'
$p = '.truth-harness/proofs/tight-counts'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:tight-counts node "$e/replay.mjs" --proof nine-block-carried-gate | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $bundle.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $bundle.theorem -Packet "$p/receipt"
```
