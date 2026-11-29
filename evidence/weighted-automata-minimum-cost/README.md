# Least-cost distinguishing words for rational automata

A word has the sum of its letters' nonnegative integer costs. Each machine gives the word an exact rational output. The goal is to distinguish those outputs at minimum total cost.

| Frozen case | Minimum | Word | Basis rows | Closure equalities | Certificate | Exact scalar operations, find / check |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Shortest Is Not Cheapest | 4 | `bb` | 2 | 1 | 361 bytes | 53 / 22 |
| Free Letter Loop | 2 | `zb` | 2 | 2 | 378 bytes | 100 / 30 |
| Cancelling Cheap Words | 3 | `ab` | 2 | 3 | 372 bytes | 213 / 100 |

The first two cases have a one-letter distinction `a` of cost 9. Free Letter Loop has infinitely many words of cost zero. Cancelling Cheap Words includes lower-cost words with nonzero walk contributions that sum to zero. Its distinguishing values are **2/3** and **0**. Discovery examines **3**, **5**, and **5** vector words respectively. The closure certificate covers every lower-cost word. [Frozen deterministic-support cases](suite.json) · [Frozen cancellation case](cancelling-case.json) · [Exact receipts and certificates](scored.json)

The 2026-11-29 freeze recorded the inputs, expected values, and controls before execution. A hand count in the cancellation case was corrected before execution to four cheaper words, namely the empty word, `a`, `aa`, and `b`. The first implementation run stopped on a shadowed local variable in the cost queue. It produced no results. The same frozen bytes then ran with the corrected loop.

The independent Python oracle checks its support-graph assumptions before using Dijkstra on the first two cases. It requires a single nonzero left initial state, at most one nonzero left transition per state and symbol, and a zero right final column. The cancellation case uses explicit rational walk sums on all words through cost 3. The zero-optimum control needs no lower-span rows. A letter costing **9007199254740993** retains the cost-4 result. Wrong witness cost, absent low-cost closure, an over-budget coordinate, and negative input costs fail. [Independent oracle](oracle.py)

```truth-harness
expect: exact-computed
compute 2 + 2
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-minimum-cost .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-minimum-cost node evidence/weighted-automata-minimum-cost/replay.mjs
```

Lean and NanoDa verify that the tagged invariant and a distinguishing witness imply optimality in the rational matrix model. The proof reuses the earlier signed block and matrix composition definitions. Assemble the exact sources from the published files before running the two disposable proof stages. [Typed scope and CLI](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#minimum-cost-distinction) · [Kernel receipt](kernel-minimum-cost-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$evidence = 'evidence/weighted-automata-minimum-cost'
$source = '.truth-harness/proofs/rational-automata-cost-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = (Get-Content -Raw "$base/$file.lean") + (Get-Content -Raw "$evidence/$file.lean.inc")
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-automata-minimum-cost'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_weighted_automata_minimum_cost -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_weighted_automata_minimum_cost -Packet $packet
```
