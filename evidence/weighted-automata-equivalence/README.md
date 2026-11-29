# Rational automata equivalence and a two-letter refutation

Hidden Rational Split has two states on the left and three on the right. Their outputs agree on every word. A three-row invariant certifies the shared behavior. After changing one transition row on the right, `ab` produces **1/6** on the left and **1/4** on the right. The replay checks the exact mismatch. [Frozen suite](suite.json) · [Scores and certificates](scored.json)

```truth-harness
expect: exact-computed
compute 1 / 4 - 1 / 6
```

The 2026-11-29 freeze fixes both machines, the transition edit, expected results, and controls. The independent Python oracle computes each word's value by summing weighted state walks with `Fraction`. It checks all **31** words through length four. It sees no mismatch on the original pair and finds `ab` as the first mismatch after the edit. Discovery examines **7** vector words for the equivalent pair and **5** for the edited pair. The invariant certificate uses **463** bytes and the counterexample uses **192**. [Independent oracle](oracle.py)

Changing the initial right mixture from `[1/3, 2/3, 0]` to `[1/4, 3/4, 0]` preserves the original basis and transition coordinates. New initial coordinates `[2, 0, -1]` close the equivalent result. The stale query binding rejects. A false counterexample, missing initial span, incorrect closure coefficient, visible basis row, and malformed transition matrix also reject.

Lean and NanoDa replay the theorem that the checked matrix premises imply equality on every word. The proof includes the signed block reduction and rational matrix linearity. The serialized case and certificate are checked independently by exact replay. [Formal acceptance receipt](kernel-equivalence-receipt.json)

```powershell
docker build --target dev -t truth-harness:weighted-automata-equivalence .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-equivalence node evidence/weighted-automata-equivalence/replay.mjs
```

```powershell
$model = 'docs/examples/lean-weighted-automata-equivalence'
$packet = '.truth-harness/proofs/rational-automata-equivalence'
./tools/lean-export-proof.ps1 -Challenge "$model/Challenge.lean" -Solution "$model/Solution.lean" -Theorem rational_weighted_automata_equivalent -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$model/Challenge.lean" -Theorem rational_weighted_automata_equivalent -Packet $packet
```
