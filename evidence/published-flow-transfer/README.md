# Flow proof transfer on published inputs

Truth Harness independently checks two externally published minimum-cost flow examples. Z3 proposed flows offline. Lean and NanoDa checked an attaining flow and a lower bound for every feasible integral flow on each original graph. The same arithmetic proof template generates both formal statements from the frozen numeric inputs. [Frozen inputs and scoring](freeze.json) · [Replay evidence](scored.json)

| Original instance | Assumptions and route | Exact optimum |
| --- | --- | ---: |
| [Aizu Online Judge GRL_6_B sample](https://judge.u-aizu.ac.jp/onlinejudge/description.jsp?id=GRL_6_B&lang=en) | The graph is acyclic. Four zero-cost unit terminals convert the two-unit supply and demand to the existing DAG routing query. The existing exact flow checker and both kernels agree. | 6 |
| [Portugal, Resende, Veiga, Patrício and Júdice, Figure 3](https://mauricio.resende.info/doc/pdnetsubr.pdf#page=14) | The cyclic signed-cost instance uses the linear arithmetic proof route. The DAG checker returns `inapplicable`. Z3 and cvc5 independently find the strictly cheaper flow query unsatisfiable. | −32 |

The source datasets supply the original arcs, capacities and costs. We preserve the Aizu integer labels and shift the paper's labels from one-based to zero-based. For the DAG handoff, every added source has just one outgoing arc and every added target has just one incoming arc. The new arcs carry exactly one unit at zero cost. Deleting those arcs recovers the original flow, and extending the original flow sends one unit along each new arc. Thus the encoding preserves feasible original flows and objective values. The Lean statements use the original balances and arcs directly.

We froze case data, expected route behavior and controls before running solvers. The Aizu publisher gives the expected value of 6. We left the paper instance's numeric optimum out of the freeze. Aizu's feasible cost-7 flow fails the exact checker on a reverse residual cost. The same flow substituted into the proof for cost 6 fails export before a proof receipt. The record measures one implementer's transfer to published examples. It leaves comparative agent performance, larger-instance proof budgets, and a reusable certificate admission path for cyclic flows open. [Candidate flows](candidates.json) · [Controls](controls.json)

## Replay

The build can fetch dependencies. All runs below use the resulting images offline.

```powershell
docker build --target dev -t truth-harness:published-flow .
$e = 'evidence/published-flow-transfer'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:published-flow node "$e/replay.mjs"
```

The replay regenerates the exact DAG receipt, checks both formal source pairs against their saved receipts, and replays the scope refusal. To independently replay a formal source pair, use the [pinned proof image instructions](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and repeat for each case ID.

```powershell
$id = 'pdnet-test-min'
$p = ".truth-harness/proofs/$id"
New-Item -ItemType Directory -Force -Path $p | Out-Null
$b = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:published-flow node "$e/replay.mjs" --proof $id | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $b.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $b.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $b.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $b.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $b.theorem -Packet "$p/receipt"
```

Append `--wrong-witness` after `aizu-grl-6-b-sample` to regenerate the rejected solution against the same challenge. To regenerate a candidate, pipe the generated `--smt $id solve` model to `z3 -in` inside the container. To repeat the cheaper-flow check, use `--smt pdnet-test-min below` with Z3 and cvc5.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:published-flow sh -ec 'node evidence/published-flow-transfer/replay.mjs --smt pdnet-test-min below | z3 -in'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:published-flow sh -ec 'node evidence/published-flow-transfer/replay.mjs --smt pdnet-test-min below | cvc5 --lang smt2'
```
