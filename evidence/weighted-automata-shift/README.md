# Negative transition traces rule out a minimal nonnegative model

An invertible Hankel minor of order r forces every equivalent model to have at least r states. A shifted Hankel block records the word obtained by inserting one fixed word between every prefix and suffix. At exactly r states, the trace of the shifted block multiplied by the inverse minor equals the trace of the inserted transition product. A negative trace excludes r-state nonnegative realizations. [Frozen cases](suite.json) · [Certificates and receipts](scored.json)

| Case | Ordinary trace lower bound | Shifted trace | Nonnegative state interval | Certificate | Lower / upper replay operations |
| --- | ---: | ---: | --- | ---: | ---: |
| Four Phase Large Leakage | 3 | −1 | [4, 4] | 975 bytes | 207 / 72 |
| Six Phase Large Leakage | 3 | −2 | [5, 6] | 1371 bytes | 418 / 112 |
| Two Reflections Compose | 2 | −1 | [4, 4] | 1115 bytes | 199 / 120 |

The first row closes the previous **[3, 4]** trace interval. The second also has an unrestricted lower bound of four. This certificate gives **[5, 6]** and the later [bounded trace](../weighted-automata-bounded-trace/README.md) closes it at **6**. The third uses two nonnegative permutations of four phases with unequal positive observations. In the three-state signed realization, `a` and `b` have trace **1** and their squares have trace **3**. The word `ab` has trace **−1**. The two individual checks therefore fail to exclude three states, while the combined word succeeds.

The independent oracle uses a signed delay model for the two unary cases. For the reflections it checks all **63** words through length five using the scalar action and an independent three-character formula. Wrong inverse, nonnegative shifted trace, unknown symbol, and stale binding reject. The first reflection replay found an object-key order mismatch in the reused certificate producer. The producer now fixes model field order before binding the query. The original frozen input and its expected outcomes remained the same. [Independent oracle](oracle.py)

```truth-harness
expect: exact-computed
compute 1 - 2
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-shift .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-shift node evidence/weighted-automata-shift/replay.mjs
```

Lean and NanoDa check the general equal-dimension trace implication. The proof derives the shifted factorization, proves that a rational square right inverse is also a left inverse, and shows the trace of a product of nonnegative transition matrices is nonnegative. [Typed scope and certificate format](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#shifted-transition-trace) · [Kernel receipt](kernel-shift-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$parts = @('weighted-automata-minimization', 'weighted-automata-nonnegative', 'weighted-automata-trace', 'weighted-automata-shift')
$source = '.truth-harness/proofs/rational-automata-shift-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = Get-Content -Raw "$base/$file.lean"
    foreach ($part in $parts) { $body += Get-Content -Raw "evidence/$part/$file.lean.inc" }
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-automata-shift'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_automata_shifted_trace_nonnegative -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_automata_shifted_trace_nonnegative -Packet $packet
```
