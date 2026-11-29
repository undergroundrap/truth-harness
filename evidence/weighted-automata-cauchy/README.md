# Check weighted expressions without forgetting letter order

A signed expression factors as `((2/3)a - (1/5)b)(1 + (1/7)b)`. Truth Harness compiles the factored and expanded expressions to rational automata with **7** and **12** states. A five-row invariant proves all-word equality. Replacing the expanded `ab` term by `ba` preserves the commutative polynomial and changes the value on `ab` from **2/21** to **0**. [Frozen expressions and controls](suite.json) · [Scores and certificates](scored.json)

| Case | Result | Compilation / replay scalar operations | Certificate |
| --- | --- | ---: | ---: |
| Weighted Distributivity with Empty Factor | Equivalent on all words | 14 / 92 | 1117 bytes |
| Reversed Weighted Word | Distinguishes on `ab` | 14 / 12 | 372 bytes |

The 2026-11-29 freeze fixes both expressions, the edit, and expected outcomes. The Markdown notation above uses juxtaposition for ordered concatenation and 1 for the empty word coefficient. An independent Fraction oracle expands the polynomial support directly and compares the sorted-letter projection. It checks four support words in the equivalent pair and five after the edit. A zero product agrees with zero, and unequal constants distinguish on the empty word. Optional prices also compose with the tagged span. In that control `bb` distinguishes at minimum cost **4**. Stale input binding, unknown letters, and a compiled model outside the state budget retain their own failure results. [Independent polynomial oracle](oracle.py)

```truth-harness
expect: exact-computed
compute (2 / 3) * (1 / 7)
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-cauchy .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-cauchy node evidence/weighted-automata-cauchy/replay.mjs
```

Lean and NanoDa verify that direct sums add coefficients and the cross block computes the sum over every ordered split of a word. The proof includes the split with an empty left factor. The executable checker recompiles the serialized expressions and checks the resulting matrix certificate. [Expression format](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#verify-weighted-word-expressions) · [Kernel receipt](kernel-cauchy-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$evidence = 'evidence/weighted-automata-cauchy'
$source = '.truth-harness/proofs/rational-expression-operators-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = (Get-Content -Raw "$base/$file.lean") + (Get-Content -Raw "$evidence/$file.lean.inc")
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-expression-operators'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_automata_expression_operators -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_automata_expression_operators -Packet $packet
```
