# Fixed routing composition · November 29, 2026

Two related synthetic DAG routing problems tested whether independent evidence modules can establish an original claim. The only change between instances was one direct arc cost. Four fresh Codex agents each received one subproblem. A fifth received the checked module summaries alone. [Frozen protocol](protocol.md) · [Case inputs](suite.json) · [Prompts and source hashes](freeze.json)

| Case | Relaxed lower bound | Fixed-route upper bound | Joint receipt | Independent enumeration |
| --- | ---: | ---: | --- | --- |
| Switchyard tight | 6 | 6 | Fixed optimum **6** | Fixed optimum **6** |
| Switchyard gap | 6 | 7 | Fixed optimum in **[6, 7]** | Fixed optimum **7** |

All four module submissions replayed. Both relaxed flows route sources 0 and 1 to each other's fixed destinations. The lower bound still applies because every fixed family is feasible in the interchangeable model. The first fixed witness attains that same cost using the original destination identities. The second fixed witness establishes a feasible cost of 7. Its bound join has a gap of 1. The small exhaustive oracle establishes 7 independently, outside the join. [Raw agent responses](responses.json) · [Original request bytes, separate module receipts, and joined scores](scored.json)

The composition agent correctly reported an optimum only for the tight case. The evaluator also tried a swapped route family, a witness bound to the relaxation hash, and a fixed family that overused a shared arc. Every control was rejected at its intended boundary. The retained lower module verified in the same reports. [Checked summary prompt](review-plan.json) · [Composition response](review-answer.json) · [Composition score](review-scored.json) · [Rejected controls](scored.json)

## Evidence links

The lower module depends on the original query and the checked transformation that erases only destination identity. Its nested receipt verifies the relaxed optimum. The upper module depends on the same original query and checks exact source-target endpoints, arc capacities and signed costs on the submitted routes. The joined claim depends on both receipts and equality of their bounds. These relationships appear in the replay reports' `claim`, `lower_evidence`, and `upper_evidence` fields. The independent enumeration is recorded separately as `oracle`. [Checker and scope](../../docs/FIXED_ROUTING_BOUNDS.md) · [Scored dependencies](scored.json)

This experiment uses exact runtime arithmetic on two related instances. Its conclusions concern those instances and the observed handoffs. Source-specific lower bounds for cases with a remaining gap are a separate capability.

## Replay in Docker

Run from the repository root. Provisioning the `dev` image can require internet. Both checks execute offline against the frozen submissions and source hashes. Pass the historical image ID as the packet binding. The image tag selects the actual Docker runtime for this reproduction.

```powershell
docker build --target dev -t truth-harness:fixed-routing-evidence .
$binding = (Get-Content -Raw evidence/fixed-routing-composition/freeze.json | ConvertFrom-Json).image
$flags = @('run','--pull=never','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges')
docker @flags truth-harness:fixed-routing-evidence node evidence/fixed-routing-composition/study.mjs score $binding
docker @flags truth-harness:fixed-routing-evidence node evidence/fixed-routing-composition/study.mjs review $binding
```
