# Trace bounds close nonnegative state counts under weaker separation

The crossed-entry test rejects the full matching on two frozen unary series. The trace certificate uses the same matched Hankel block and the same independent upper model. On the four-phase and eight-phase inputs it certifies exact nonnegative state counts of **4** and **8**. [Frozen inputs and expected outcomes](suite.json) · [Scores and certificates](scored.json)

| Case | Low output | Trace quotient | State bounds | Lower / upper replay operations | Certificate |
| --- | --- | --- | --- | ---: | ---: |
| Four Phase Weaker Separation | 1/7 | 49/16 | [4, 4] | 172 / 72 | 921 bytes |
| Eight Phase Weaker Separation | 1/45 | 2025/287 | [8, 8] | 882 / 152 | 1903 bytes |

The 2026-11-29 freeze records two new cases, the earlier boundary input, a remaining gap, a nonuniform weighting, and rejected controls. The independent periodic oracle uses scalar phase differences to determine each crossed product. It sums exact rational values and checks the ceiling. The verifier recomputes the same entries by evaluating the signed rational model. [Independent oracle](oracle.py)

The earlier product-equality boundary closes from **[3, 4]** to **4**. Increasing the low output to **1/4** leaves **[3, 4]** under the trace method as well. On the profile with low output 1/7, replacing uniform weights by `[1, 2, 1, 2]` lowers the quotient from **49/16** to **49/17** and leaves **[3, 4]**. Negative weights, all-zero weights, wrong dimensions, and stale query digests reject.

```truth-harness
expect: exact-computed
compute 49 / 16 - 3
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-trace .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-trace node evidence/weighted-automata-trace/replay.mjs
```

Both kernels check the trace inequality for any nonnegative equivalent model and chosen nonnegative row scaling. The proof uses cyclicity of trace, nonnegative entries of the reversed factor product, and a finite rational sum-of-squares inequality. The executable checker computes the scaled trace and rounds its quotient upward. [Matrix conditions](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#trace-lower-bounds) · [Kernel receipt](kernel-trace-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$parts = @('weighted-automata-minimization', 'weighted-automata-nonnegative', 'weighted-automata-trace')
$source = '.truth-harness/proofs/rational-automata-trace-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = Get-Content -Raw "$base/$file.lean"
    foreach ($part in $parts) { $body += Get-Content -Raw "evidence/$part/$file.lean.inc" }
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-automata-trace'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_automata_trace_state_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_automata_trace_state_bound -Packet $packet
```
