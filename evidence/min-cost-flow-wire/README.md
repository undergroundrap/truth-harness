# Bind flow proofs to original input bytes

The proof generator's `--bind-input` option adds an equality between the typed graph's canonical rendering and the original statement bytes. It works for both optimality and infeasibility. Lean regenerates the header and every signed arc from the typed object. A list-of-lines proof combines the checked chunks, so the kernel does not have to compare one large computed string. Both Lean and NanoDa replay the resulting statement. [Canonical wire model](../../docs/examples/lean-min-cost-flow/Wire.lean) · [Scored proofs](scored.json)

| Input | Statement joins the exact source bytes with | Export bytes |
| --- | --- | ---: |
| [Library Checker example_00](../min-cost-flow-certificates/upstream/example_00.in) | Optimum −2 | 6,276,210 |
| [Library Checker handmade_03](../min-cost-flow-certificates/upstream/handmade_03.in) | Optimum −6,684,939 on the 7,800-byte public input | 8,102,213 |
| [In-house signed lower bound case](../min-cost-flow-cuts/signed-lower-cut.in) | Infeasibility from a signed cut | 6,252,554 |

Changing the candidate's encoded header from 5 arcs to 4 while leaving the challenge and graph fixed fails export. The normal generator's input parser still accepts whitespace variants. Exact binding accepts the canonical decimal rows, single spaces within rows, LF line endings and a final newline. [Source binding cases](cases.json) · [Rejected header edit](changed-header.json)

## Replay

Use the offline development image and [pinned independent proof checker](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).

```powershell
docker build --target dev -t truth-harness:flow-input .
$e = 'evidence/min-cost-flow-wire'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-input node "$e/replay.mjs"
```

The replay matches regenerated statements and solutions to the saved receipts. Use `--proof handmade_03` to emit the complete source pair for a fresh admission and replay. Use `--proof example_00 --changed-header` to generate the rejected candidate.

```powershell
$p = '.truth-harness/proofs/flow-raw-input'
New-Item -ItemType Directory -Force -Path $p | Out-Null
$b = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:flow-input node "$e/replay.mjs" --proof handmade_03 | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $b.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $b.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $b.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $b.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $b.theorem -Packet "$p/receipt"
```

For a new query, use `node tools/min-cost-flow-proof.mjs --bind-input query.in certificate.json` inside the existing development image and check the generated source pair using the same pinned kernels.
