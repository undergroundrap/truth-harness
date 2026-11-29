# Nonnegative automata need more states than signed automata

A four-phase unary series needs **3** unrestricted rational states and **4** nonnegative rational states. A ten-phase series with no zero outputs needs **6** unrestricted states and **10** nonnegative states. The verifier uses the signed minimized models as inputs and checks the original nonnegative cycles as upper witnesses. Reversing the signed difference blocks reuses the existing equivalence coordinates exactly. [Frozen phases and controls](suite.json) · [Exact certificates](scored.json)

| Case | Unrestricted states | Nonnegative states | Zero entries in witness | Lower / upper replay operations | Certificate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four Phase Zero | 3 | 4 | 8 | 92 / 60 | 883 bytes |
| Ten Phase Positive | 6 | 10 | 0 | 1369 / 192 | 2561 bytes |

Four Phase Zero reproduces the published positive realization example with impulse response 0, 0, 1, 1 repeated. The ten-phase positive-output case is the new instance in this packet. [Benvenuti and Farina, Example 7](https://sites.math.rutgers.edu/~sussmann/papers/res-farina-tutorial-positive-realization.pdf#page=9)

The 2026-11-29 freeze fixes the cycle construction, scores, selected prefix and suffix rule, and rejected controls. The oracle independently computes the scalar series from the period. It expands a smaller Hankel determinant for the unrestricted lower bound and checks the largest cross product in the nonnegative block. In the ten-phase case every diagonal is 1 and the largest cross product is **1/1000**, below **1/81**. The oracle checks these values without loading either machine. [Independent periodic oracle](oracle.py)

At the boundary where the two crossed entries have product **1/9**, the strict four-state lower certificate rejects. A three-pair subset verifies **[3, 4]**. The packet preserves the interval, along with rejected negative weights, a zero diagonal, and a stale query binding.

```truth-harness
expect: exact-computed
compute 81 / 1000
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-nonnegative .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-nonnegative node evidence/weighted-automata-nonnegative/replay.mjs
```

The general typed lower bound composes nonnegativity of every reachable row and suffix column, the Hankel factorization, and a finite injection into the state set. Lean and NanoDa verify this implication. The executable checker verifies the original matrix values and the upper witness. [Certificate conditions](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#nonnegative-state-bounds) · [Kernel receipt](kernel-nonnegative-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$hankel = 'evidence/weighted-automata-minimization'
$evidence = 'evidence/weighted-automata-nonnegative'
$source = '.truth-harness/proofs/rational-automata-nonnegative-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = (Get-Content -Raw "$base/$file.lean") + (Get-Content -Raw "$hankel/$file.lean.inc")
    $body += Get-Content -Raw "$evidence/$file.lean.inc"
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-automata-nonnegative'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_automata_nonnegative_state_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_automata_nonnegative_state_bound -Packet $packet
```
