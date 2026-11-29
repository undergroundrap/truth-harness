# Scale flow conservation and residual price checks

The proof generator's `--sparse-balances` option uses two verified computations. One updates the source and target balance for each arc, checks the intermediate vectors in chunks, and proves the resulting balances equal the original conservation sums. The other checks an indexed price vector once per vertex and proves each arc's cached reduced-cost bound equals the original bound. The feasible flow, objective and optimality theorem are the same. [Balance theorem](../../docs/examples/lean-min-cost-flow/Balance.lean) · [Price lookup theorem](../../docs/examples/lean-min-cost-flow/Lookup.lean) · [Scored evidence](scored.json)

| Case | Conservation work | Export bytes | Result |
| --- | --- | ---: | --- |
| Published 82-vertex, 501-arc input | 41,082 arc inspections in the per-vertex check. 1,002 endpoint updates and 32 balance checkpoints in the sparse check. | 7,886,635 | Both kernels replay the same optimum of −6,684,939 using sparse conservation. The original proof export was 7,034,683 bytes. |
| 82-vertex, 1,000-arc scaling control | 2,000 endpoint updates and 63 balance checkpoints. | 9,287,803 | Both kernels replay the optimum of −6,684,940 using sparse conservation and checked price lookup. |

The scaling control adds 499 fixed signed self-loops to the immutable published 501-arc instance. They preserve the balances and shift the objective by −1. We froze their construction before preparing the proofs. Sparse balances alone reached the 60-second export limit twice, including an isolated retry. The original per-vertex check also reached that limit in an isolated run. The same input passed after adding the checked price lookup. The operation counts describe conservation and omit other checker costs. This is a repeated workload, and replay on a full-size independently published instance remains the next scale test. [Frozen construction](freeze.json) · [Successes and timeouts](admission-metrics.json)

A second proof on the same 1,000-arc graph reuses the 501-arc optimum and checks all 499 fixed self-loops as a group. Both kernels show that removing those loops preserves conservation and shifts every feasible objective by their fixed cost. The reduction applies when a removed arc has the same source and target and equal lower and upper bounds. It gives a 7,809,461-byte export. [Fixed-loop reduction theorem](../../docs/examples/lean-min-cost-flow/FixedLoops.lean) · [Derived proof](scored.json)

The changed-balance control increases a zero-cost flow that still fits its arc bounds. It preserves the submitted objective and changes two vertex balances. The same trusted graph and optimality statement reject the candidate before a receipt. The five-arc example also replays with both sparse balances and the exact input binding enabled. [Proof receipts](scored.json)

## Replay

Use the offline development image and [pinned Lean and NanoDa checker](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
docker build --target dev -t truth-harness:flow-sparse .
$e = 'evidence/min-cost-flow-sparse'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-sparse node "$e/replay.mjs"
```

Use `--proof fixed-loop-scale` for an independent replay of the 1,000-arc source pair, or `--proof fixed-loop-reduction` for the second proof on the same graph. Append `--without-price-cache` or `--baseline` after `fixed-loop-scale` to regenerate the timed-out versions. The case IDs `handmade_03`, `example_00`, `balance-theorem`, and `changed-balance` regenerate the public case, the combined small case, the reusable balance theorem, and the rejected proposal.

```powershell
$p = '.truth-harness/proofs/flow-sparse'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$b = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-sparse node "$e/replay.mjs" --proof fixed-loop-scale | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $b.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $b.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $b.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $b.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $b.theorem -Packet "$p/receipt"
```
