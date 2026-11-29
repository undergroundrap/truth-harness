# Flow infeasibility from a checked cut

The flow proof generator accepts a vertex subset as an infeasibility certificate. It reuses the checked flow lower bound after setting every arc cost to zero. If the resulting lower bound is strictly positive, no feasible flow exists because every feasible flow would have cost zero in the transformed graph. The formal projection preserves endpoints, bounds and vertex balances. [Cut theorem](../../docs/examples/lean-min-cost-flow/Cut.lean) · [Scored replays](scored.json)

For a subset `S`, conservation fixes its net outflow to the sum of its original balances. Outgoing arcs contribute at most their upper bounds and incoming arcs contribute at least their lower bounds. Assigning potential −1 to `S` reproduces that upper inequality. Potential +1 gives the lower inequality. These are the Gale–Hoffman cut conditions. [Primary reference](https://kclpure.kcl.ac.uk/ws/portalfiles/portal/395082907/fast_and_trustworthy_mcfs.pdf)

| Case | What both kernels check |
| --- | --- |
| [Library Checker example_01](../min-cost-flow-certificates/upstream/example_01.in) | The supply vertex is isolated. Its required net outflow exceeds its cut maximum by 1. The self-loop leaves the balance unchanged. |
| [Library Checker example_02](../min-cost-flow-certificates/upstream/example_02.in) | The full vertex set has total balance 1. Its feasible net outflow can only be zero. |
| [In-house signed lower bound case](signed-lower-cut.in) | Vertices 0 and 1 require net outflow 2. The outgoing upper bound of 2 and incoming lower bound of 1 permit at most 1. The complementary lower cut proves the same deficit. |
| [Existing assignment Hall witness](hall-bridge.json) | Three rows have two reachable columns. Translating those five vertices to a flow subset produces capacity deficit 1, with the same missing unit as the Hall witness. |

Every singleton bound on the in-house graph passes. The two-vertex cut catches the obstruction. A nonviolating singleton fails export. Raising the outward arc capacity from 2 to 3 removes the deficit and also fails export of the cut claim. The feasible edited instance has verified optimum 13 through the original primal and dual path. [Frozen inputs and edit](freeze.json) · [Control receipts](admission-metrics.json)

For the Hall translation, each allowed assignment pair becomes a unit arc from its row vertex to its column vertex. The rows supply one each and the columns demand one each. The selected rows have no allowed outgoing arcs outside the selected neighbors, and the cut balance is the Hall deficiency. The existing assignment checker validates the original witness and both kernels independently check the derived flow instance. The general byte-to-model bridge remains a proof obligation.

## Replay

Build the development image and the [pinned proof image](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The replay below checks source hashes and certificate bindings in offline Docker.

```powershell
docker build --target dev -t truth-harness:flow-cuts .
$e = 'evidence/min-cost-flow-cuts'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-cuts node "$e/replay.mjs"
```

Use `--proof` followed by a case ID to regenerate the statement and solution. Use `cut-theorem` for the generic theorem or `assignment-hall-bridge` to check the derived flow statement. The case IDs `signed-lower-bad-cut` and `signed-lower-edited-cut` reproduce the rejection controls.

```powershell
$id = 'signed-lower-cut'
$p = ".truth-harness/proofs/$id"
New-Item -ItemType Directory -Force -Path $p | Out-Null
$b = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-cuts node "$e/replay.mjs" --proof $id | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $b.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $b.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $b.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $b.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $b.theorem -Packet "$p/receipt"
```

For another query, pass the existing proof generator a certificate with `query_sha256`, a nonempty `cut` of distinct vertex indices and `direction` equal to `upper` or `lower`. [Input and verifier instructions](../min-cost-flow-certificates/README.md#replay)
