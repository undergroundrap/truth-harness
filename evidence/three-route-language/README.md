# Verify language-constrained routes with physical vertex capacity

Three fixed commodities follow labeled arcs on a signed DAG. Each route must finish in an accepting state of its own deterministic automaton. A frozen case sends the three cheapest accepting routes through physical vertex **6** in three different states. Occupancy on the automaton product alone admits the triple at cost **−12**. Physical occupancy excludes it and gives optimum **6** with three optimal triples. Disabling language acceptance would admit private decoys and give **−120**. [Frozen case](suite.json) · [Independent oracle and replay](scored.json)

The exact frontier stores each current physical vertex and state. At the smallest active physical vertex, it records the full occupant mask before advancing the routes there. At later levels no route can return to that vertex. States govern which words accept. Collisions depend on physical vertices. The cutoff check prunes a partial cost only when the sum of exact accepting suffix minima puts every completion above the cap.

## Reuse across routing and automata

The individual graph–automaton product is the standard construction for language-constrained paths. The constrained routing claim also needs a capacity rule shared by the state copies of each physical vertex. A weighted-automata span certificate establishes that doubling the first DFA's states preserves its language on every word. The full independent, first-collision, and disjoint spectra agree before and after the replacement. [Barrett, Jacob, and Marathe](https://doi.org/10.1137/S0097539798337716) · [Exact span](equivalence-span.json)

The optimum proof reuses nonnegative vertex prices. Every state at the shared physical gate pays the same price **9**. The three cheapest priced accepted distances are **4**, **5**, and **6**. Physical disjointness permits at most one payment, giving a lower bound of **4 + 5 + 6 − 9 = 6**. Both kernels check every product-edge inequality, every accepting terminal state, the deterministic tables, and the physical witness against the canonical input. [Typed proof rules](../../docs/examples/lean-three-route-wire/Regular.lean) · [Primary kernel receipt](kernel-receipt.json)

## Wider holdout

Six private binary diamonds per commodity add **18** binary choices without changing the gate states. Each diamond contributes cost zero or one after canceling signed charges beyond the safe-integer range. The independent reference convolves the small case with the binomial coefficients for these choices. The wider case has **2,097,152** independent triples, **1,048,576** feasible triples, and exactly **3** optima at **6**. A cutoff of **5** rejects every feasible triple. The cutoff of **6** retains the three optima. [Frozen holdout](holdout-suite.json) · [Holdout kernel receipt](holdout-kernel-receipt.json)

| Replay of the 71-vertex case | Coefficient updates | Peak pending coefficients | Certificate bytes |
| --- | ---: | ---: | ---: |
| Full | 3,377 | 152 | 2,297 |
| At most 6 | 2,863 | 128 | 1,176 |

The test suite checks the frozen small case with exhaustive paths and separately compares 72 generated inputs and 216 cutoff replays. A corrupted collision mask, a witness using three copies of one gate, and a rejected label word each fail their respective checks. The normal API returns a resource refusal when its work or term budget is reached. The dual-kernel receipts prove the two canonical optima. The full counting frontier and the DFA replacement have exact replay. This problem family adds one to the tally, and the wider input is a continuation.

The gate price also guides a smaller disjoint-only replay on a case with different savings per route. [Price-guided cutoff](../three-route-language-priced-cutoff/README.md)

Mandatory graph bridges also permit state-aware composition. The seven-block result uses one local spectrum and keeps the automata's state offsets through six signed separators. [Language series replay](../three-route-language-series/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:route-language .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:route-language node evidence/three-route-language/replay.mjs
```

To regenerate the proof, use `holdout-` as the file prefix for the 71-vertex case. The pinned proof image setup is in the [Lean proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
$e = 'evidence/three-route-language'
$p = '.truth-harness/proofs/route-language'
$prefix = ''
New-Item -ItemType Directory -Force -Path $p | Out-Null
$bundle = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:route-language node tools/three-route-language-optimum.mjs "$e/${prefix}query.json" "$e/${prefix}witness.json" "$e/${prefix}prices.json" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $bundle.status -ne 'prepared') { throw 'Expected matching bounds' }
Set-Content -LiteralPath "$p/Challenge.lean" -Value $bundle.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content -LiteralPath "$p/Solution.lean" -Value $bundle.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem three_wire_language_optimum -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem three_wire_language_optimum -Packet "$p/receipt"
```
