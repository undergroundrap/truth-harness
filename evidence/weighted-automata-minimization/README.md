# Minimal rational automata from finite Hankel witnesses

A five-state machine has reachable rank **3** and observable rank **4**. Its smallest equivalent rational machine has **2** states. Two hidden modes cancel in every output, and the fifth state cannot be reached. Changing one initial weight by exactly `1/10^24` makes one hidden mode visible. The smallest equivalent machine then needs **3** states. [Frozen models and edit](suite.json) · [Exact certificates and scores](scored.json)

| Case | Minimum states | Exact operations, Hankel discovery / lower replay / upper replay | Certificate |
| --- | ---: | ---: | ---: |
| Hidden Cancelling Modes | 2 | 772 / 38 / 172 | 837 bytes |
| Tiny Visible Mode | 3 | 1127 / 128 / 186 | 1348 bytes |

The 2026-11-29 freeze records both expected state counts, the two space ranks, explicit minor words, expected determinants, and rejected controls. The independent Python oracle compares **63** words through length five on each original and minimized pair. It enumerates all words through length four to recover the two space ranks and expands the frozen minors. The first determinant is **1**. The edited determinant is **9/10240000000000000000000000**, which remains nonzero in exact arithmetic. The all-word invariant supplies the upper proof independently of those finite comparisons. [Independent oracle](oracle.py)

The replay recomputes word values on the original. It rejects a repeated prefix that makes the minor singular, a mismatched claimed model size, an incorrect minimized output with a fresh binding, and a stale binding after changing the initial mixture. Under the tool's nonempty state convention, the zero series takes a one-state model with an empty lower witness.

```truth-harness
expect: exact-computed
compute 9 / 10240000000000000000000000
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-minimization .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-minimization node evidence/weighted-automata-minimization/replay.mjs
```

Both kernels verify the general lower-bound implication. The proof derives the reachable-observable factorization and proves the rational dimension bound by eliminating one pivot at a time. The executable witness checks supply the concrete minor and all-word equivalence. [Typed and executable scope](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#minimum-state-realizations) · [Kernel receipt](kernel-hankel-receipt.json)

```powershell
$base = 'docs/examples/lean-weighted-automata-equivalence'
$evidence = 'evidence/weighted-automata-minimization'
$source = '.truth-harness/proofs/rational-automata-hankel-source'
New-Item -ItemType Directory -Force $source | Out-Null
foreach ($file in 'Challenge', 'Solution') {
    $body = (Get-Content -Raw "$base/$file.lean") + (Get-Content -Raw "$evidence/$file.lean.inc")
    [IO.File]::WriteAllText((Join-Path (Resolve-Path $source) "$file.lean"), $body)
}
$packet = '.truth-harness/proofs/rational-automata-hankel'
./tools/lean-export-proof.ps1 -Challenge "$source/Challenge.lean" -Solution "$source/Solution.lean" -Theorem rational_automata_hankel_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$source/Challenge.lean" -Theorem rational_automata_hankel_lower_bound -Packet $packet
```
