# Prove the minimum cost of a concrete automata input

Lean and NanoDa check the exact canonical query and certificate bytes for Free Cancellation. The word `xy` distinguishes the two machines with values **2/5** and **0** and costs **3**. Every cheaper word consists entirely of free `x` steps. Its left row stays of the form `[1, 1, k]` and all such outputs cancel. The right output is always zero. [Input](query.json) · [Certificate](certificate.json) · [Proof acceptance](kernel-receipt.json)

One transition edit creates an output difference of **1/9007199254740993** on the free word `x`. Both kernels accept the edited optimum of **0**. The comparator rejects the original solution against the edited challenge. [Edited input](changed-query.json) · [Edited certificate](changed-certificate.json) · [Edited proof acceptance](changed-kernel-receipt.json)

The 2026-11-29 freeze records the models, edit, expected values, and rejection cases. An independent Python oracle checks the affine invariant for all free prefix lengths and computes the witness values. The first generated challenge exceeded the 16 MiB export cap because a generic alphabet-validity predicate pulled in a large dependency. Using the exact parsed alphabet as a trusted literal keeps the input, result, and admission limits fixed. The final solution exports are **8,070,869** and **8,069,431** bytes. [Frozen cases](suite.json) · [Oracle](oracle.py) · [Exact and recorded formal evidence](scored.json)

```truth-harness
expect: exact-computed
compute 1 / 9007199254740993
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-wire .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-wire node evidence/weighted-automata-wire/replay.mjs
```

The following proof replay uses the pinned [Lean admission image](../../docs/LEAN_PROOF_LANE.md). Image provisioning needs internet. These proof stages run offline. The checked statement relates the literal input bytes to a typed model, establishes the premise of the cost-tagged theorem, and proves the exact optimum and witness outputs.

```powershell
$example = 'evidence/weighted-automata-wire'
$original = '.truth-harness/proofs/weighted-wire-original'
$changed = '.truth-harness/proofs/weighted-wire-edited'
./tools/lean-export-proof.ps1 -Challenge "$example/Challenge.lean" -Solution "$example/Solution.lean" -Theorem weighted_wire_minimum_cost -Packet $original
./tools/lean-export-proof.ps1 -Replay -Challenge "$example/Challenge.lean" -Theorem weighted_wire_minimum_cost -Packet $original
./tools/lean-export-proof.ps1 -Challenge "$example/changed-Challenge.lean" -Solution "$example/changed-Solution.lean" -Theorem weighted_wire_minimum_cost -Packet $changed
./tools/lean-export-proof.ps1 -Replay -Challenge "$example/changed-Challenge.lean" -Theorem weighted_wire_minimum_cost -Packet $changed
```

Wrong witness cost, a stale receipt after a matrix edit, noncanonical bytes, and an unpriced query are rejected during preparation. The source generator and exact replay cover accepted canonical cost certificates within the checker limits. [Prepare your own canonical input](../../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md#prove-a-canonical-cost-query)
