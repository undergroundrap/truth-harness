# Minimum-cost flow proofs on published benchmarks

One Lean theorem proves optimality of a bounded integral flow from its feasible witness and a matching potential lower bound. The same proof generator accepts user-supplied instances in Library Checker's format, including cycles, parallel arcs, negative lower bounds and signed costs. It emits a statement and a candidate proof for the existing offline Lean and NanoDa check. [Theorem](../../docs/examples/lean-min-cost-flow/Model.lean) · [Proof generator](../../tools/min-cost-flow-proof.mjs)

| Frozen Library Checker input | Vertices | Arcs | Proved optimum | Proof export bytes |
| --- | ---: | ---: | ---: | ---: |
| [example_00](upstream/example_00.in) | 3 | 5 | −2 | 6,014,146 |
| [large_costs_02](upstream/large_costs_02.in) | 15 | 28 | −33 | 6,178,931 |
| [handmade_03](upstream/handmade_03.in) | 82 | 501 | −6,684,939 | 7,034,683 |

The inputs preserve the upstream bytes at the frozen revision. The upstream data is distributed under Apache 2.0. We fixed the input hashes and success conditions before candidate generation. [Frozen inputs](freeze.json) · [Upstream files](https://github.com/yosupo06/library-checker-problems/tree/f9cf383b473eb8c74836b89594ad9ea52d67b7de/graph/min_cost_b_flow/gen) · [Upstream license](upstream/LICENSE)

For an arc with reduced cost `r = c + p[source] − p[target]`, every flow within the arc bounds pays at least `r × upper` when `r < 0` and `r × lower` otherwise. Conservation cancels the extra price terms against the dot product of prices and balances. Summing the arc bounds and subtracting that balance charge gives a cost lower bound for every feasible flow. A witness attaining the lower bound closes the optimum. This is the established min-cost flow residual optimality method. Abdulaziz and Ammer document independent optimality certification in Isabelle/HOL. [Primary paper](https://kclpure.kcl.ac.uk/ws/portalfiles/portal/395082907/fast_and_trustworthy_mcfs.pdf)

Z3 found primal and dual candidates for the two smaller graphs. It reached the 30-second limit on the 501-arc graph. There, the producer asked Z3 for feasibility, cancelled 55 negative residual cycles, and used residual distances to get potentials. Both kernels provide the evidence for the answer. [Candidate producer](solve.mjs)

The monolithic Lean check for 501 arcs exited 137 under the 1 GiB cap. The successful proof checks arc chunks of up to 16 and one balance per named lemma, then combines them with the same general theorem. Changing one price while keeping the trusted statement and witness fixed makes export fail. [Metrics and negative control](admission-metrics.json) · [Scored evidence](scored.json)

## Replay

Build the development image and the [pinned proof image](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The runs below use offline Docker.

```powershell
docker build --target dev -t truth-harness:min-cost-flow .
$e = 'evidence/min-cost-flow-certificates'
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:min-cost-flow node "$e/replay.mjs"
```

To independently check a named theorem, regenerate the source pair and pass it to the existing proof checker. Use `--theorem` with no case ID for the general theorem. For the altered price, append `--alter-price` after `example_00` and expect rejection during export.

```powershell
$id = 'handmade_03'
$p = ".truth-harness/proofs/$id"
New-Item -ItemType Directory -Force -Path $p | Out-Null
$b = docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:min-cost-flow node "$e/replay.mjs" --proof $id | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $b.theorem) { throw 'Expected a proof source pair' }
Set-Content "$p/Challenge.lean" -Value $b.challenge_source -Encoding utf8NoBOM -NoNewline
Set-Content "$p/Solution.lean" -Value $b.solution_source -Encoding utf8NoBOM -NoNewline
./tools/lean-export-proof.ps1 -Challenge "$p/Challenge.lean" -Solution "$p/Solution.lean" -Theorem $b.theorem -Packet "$p/receipt"
./tools/lean-export-proof.ps1 -Replay -Challenge "$p/Challenge.lean" -Theorem $b.theorem -Packet "$p/receipt"
```

For your own flow, run `node tools/min-cost-flow-proof.mjs <query.in> <certificate.json>` inside the same development image. The query starts with `n m`, then contains `n` net outflows and `m` rows of `source target lower upper cost`. An optimality certificate has `query_sha256`, `objective`, `flows` and `potentials`. Use canonical decimal strings for the last three and preserve the original arc and vertex order. Use `--certificate` followed by a frozen case ID for a working example. The generator accepts up to 100 vertices and 1,000 arcs. The measured proof budget covers the three instances above. The kernels establish the typed graph statement. The raw input parser and candidate generation remain outside the kernel claim. [Infeasibility certificates](../min-cost-flow-cuts/README.md)

A candidate can be regenerated offline with the same image. Omit `--cancel-cycles` for the two smaller cases.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:min-cost-flow node "$e/solve.mjs" handmade_03 --cancel-cycles
```

Use `--bind-input` to check equality to the original canonical bytes in the same formal statement. [Canonical input binding](../min-cost-flow-wire/README.md)
