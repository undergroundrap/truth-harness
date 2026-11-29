# Reproducible CS evidence

[All results](../docs/RESULTS.md) · [Problem coverage and gaps](COVERAGE.md) · [When a result has several proofs](../docs/RESULTS.md#when-a-result-has-several-proofs)

These packets include held-out agent experiments and deterministic verifier comparisons. The agent trials preserve the original cases, protocol, responses, and scoring code. Each run records the conclusions supported by its offline replay.

Publication was authorized after collection. The original protocols preserve which material was kept outside the solvers' context during each trial.

## Shortest paths into assignment

The reviewed weighted-assignment checkpoint replayed at **7**. Six fresh agents then solved three synthetic cases. Both arms found a routing optimum of **11**, refuted the claimed optimum **12** with a feasible cost **6**, and established that shared capacity raises the relaxed optimum from **8** to **11**. All six submissions replayed. Each arm scored 3/3 for correctness, scope, and replay and 2/3 on the manually graded discovery rubric. Both refutation explanations omitted the explicit comparison of 6 to 12 in the graded field, although the witness checker made that comparison. The independent checks kept the bad dual certificate, original cost-12 proposal, and over-capacity relaxed solution as rejected controls. [Protocol](assignment-transfer/protocol.md) · [Checkpoint receipt](assignment-transfer/checkpoint-docker-receipt.json) · [Raw trials](assignment-transfer/responses.json) · [Scores and receipts](assignment-transfer/scored-replay.json)

## Routing into min-cost flow

Four fresh agents had one offline verifier call during solving. The control and catalog arms each gave all four numerical answers. On Canal, both agents used one potential vector to certify the original optimum **9** and the optimum **2** after raising one arc capacity from one to two. On Depot, fixed pairs cost **8**, while interchangeable destinations cost **3**. The catalog agent explained the source-identity issue but selected aggregate flow for the original fixed problem. The verifier returned `inapplicable`. The final response retained the wrong route choice and scope field, so this row earned neither scope nor replay credit. [Protocol](capacitated-routing/protocol.md) · [First responses](capacitated-routing/first.json) · [Tool feedback](capacitated-routing/feedback.json) · [Final responses](capacitated-routing/final.json) · [Scores and receipts](capacitated-routing/scored.json)

| Measure | Control | Catalog |
| --- | ---: | ---: |
| Correct numerical values | 4/4 | 4/4 |
| Correct first verifier choice | 2/2 | 1/2 |
| Assumptions matched | 2/2 | 1/2 |
| Final cases replayed | 2/2 | 1/2 |
| Original potentials reused across the capacity change | 1/1 | 1/1 |

The sample is small and the scope explanations were reviewed by the experimenter. Both arms received the same tool interface. Solver context isolation followed the prompt protocol. The offline checks use exact integer arithmetic and run independently of the model.

### Continue from evidence

A fifth fresh agent received the Canal graph and the two previously accepted witness records. It computed that raising capacity to three preserves a lower bound of **−5** from the old potentials. It reused the feasible cost-2 flow, replaced the potentials, and certified that the new exact optimum remains **2**. The old potentials fail the residual check on this new instance. The continuation replay includes both the failed old certificate and the accepted replacement. This is reuse across related instances with an explicit limit on which evidence transfers. [Evidence links](capacitated-routing/lineage.json) · [Selected prompt](capacitated-routing/resume-plan.json) · [Raw response](capacitated-routing/resume-answer.json) · [Continuation replay](capacitated-routing/resume-scored.json)

## Compose fixed-pair bounds

Four agents independently produced flow and route witnesses on two new inputs. Both lower and both upper modules replayed. A fresh agent used only the checked bounds to establish an optimum of **6** on one instance and preserve **[6, 7]** on the other. An independent exhaustive check separately found optimum **7** in the second case. The packet preserves rejected examples of wrong pairing, wrong query binding, and exceeded capacity. [Trial and offline replay](fixed-routing-composition/README.md)

## Close the fixed-pair gap by branching

Two fresh agents chose the same capacity-one arc and supplied source-specific shortest-path profiles. An offline check established a new lower bound of **7** and reused the earlier feasible cost-**7** witness. This closes the earlier interval through a separate certificate path. [Raw trial results and offline replay](bottleneck-routing/README.md)

## Condition on two interacting bottlenecks

On Double Gate, either marked arc alone leaves **[19, 22]**, while treating both owners jointly establishes **22**. Both fresh agents found the same result and feasible witness. One lower certificate failed the strict input format and remains visible. [Double Gate trial and offline replay](interacting-bottlenecks/README.md)

## Reuse cyclic order across triples

Four-Label Reversal composes the cyclic-order theorem across overlapping triples. The one-surcharge bound leaves **[19, 22]**. Two surcharges close the optimum at **22** with zero joint states. A cheaper unreachable deviation leaves **[18, 22]**, and the colliding witness is rejected. [Frozen comparison and offline replay](ring-triple-projection/README.md)

Per-label reachability closes both unreachable-arc variants at **22**. Weighted surcharges also close the usable cheap arc at **20**, where the reachable pooled bound is **18**. The weighted checker closes two new cases at **15** and **27**. [Reachability controls](ring-reachable-surcharge/README.md) · [Weighted cases and exact oracle](ring-weighted-surcharge/README.md)

Whole-route costs account for multiple deviations on one label and ordinary arcs needed to complete a deviating path. They close two new cases at **7** and **11**. Exhaustive individual paths verify the two cost categories and independent joint frontiers verify the optima. [Whole-route cases and controls](ring-route-cost/README.md)

Vertex prices account for a shared arrival position. The unpriced order bound is **1** and the priced independent bound is **0** on Priced Clockwise Swap. Composing the two certifies **5**, which the complete frontier independently matches. [Price certificates and controls](ring-vertex-prices/README.md)

The offline price producer finds the two prices needed to certify **10** on a new two-bottleneck case. A capped search leaves **[6, 10]**, and its relaxed path certificate verifies the capped ceiling. [Discovery and standalone replay](ring-price-discovery/README.md)

Four-Crossing Price Gap has a checked optimum of **8**. An accepted mixture shows that **0** is the strongest lower bound this vertex-price relaxation can produce on the case. This identifies a gap for a stronger method to close. [Price-ceiling counterexample](ring-price-ceiling/README.md)

A six-leaf vertex-split certificate closes Four-Crossing Price Gap at **8**. On a new crossing-and-toll problem, the best single split gives **3** and a seven-leaf policy certifies **11**. The complete frontier independently confirms both optima. [Vertex-split policies, controls, and replay](ring-vertex-splits/README.md)

Three Crossing Blocks composes bounds across forced positions and certifies **22**. The check reduces route arc relaxations from **2,981** to **567** and scans **984** arcs to establish the two cuts. A control with ambiguous positions is rejected. [Forced separator replay](ring-segments/README.md)

Separator tables handle multiple possible labeled assignments at each cut. Separate minima give **0** on a new two-cut problem, while composing compatible entries certifies **3**. The earlier cycle control now replays at **25**. [Separator tables and controls](ring-separator-tables/README.md)

## Count disjoint route pairs on signed DAGs

The signed cost checker carries multiplicities through independent path sums and subtracts colliding pairs by their earliest common vertex. On a new non-layered DAG, the checked spectrum contains six pairs and has a unique optimum of **−2**. A stationary-route case closes at **1**. [Exact coefficients, controls, and dual-kernel lemmas](disjoint-dag-cost-spectrum/README.md)

Reduced costs let the checker discard high-cost terms safely even on a graph with a negative exit. A new case retains its unique optimum of **−10** with at most two terms per row. The complete spectrum peaks at 40. [Capped replay and independent oracle](disjoint-dag-cost-cap/README.md)

A capped certificate also supports recovering explicit paths. On a tied-optimum graph, grouped edge removal takes **17** probes compared with **58** individual probes. The standalone witness checker confirms cost **−5** on the original graph. [Recovered witness and rejected controls](disjoint-dag-witness/README.md)

On Wide Integer Detour, both proof kernels certify the optimum **3** for the exact canonical graph and witness inputs. A one-unit edit changes the optimum to **4**, and comparison rejects applying the original proof to the changed graph. [Concrete inputs, statement, and proof](disjoint-dag-kernel-input/README.md)

## Compare rational automata

A three-row invariant certifies equality on all words for models with two and three states. A changed transition yields **1/6** and **1/4** on `ab`. A new initial mixture reuses the basis and transition coordinates after checking its initial coordinates. [Frozen cases and offline replay](weighted-automata-equivalence/README.md)

Tagged spans certify cheapest distinguishing words at **4**, **2**, and **3**. They handle infinitely many free prefixes and exact cancellation between state walks. The shortest one-letter witness in the first case costs **9**. [Cost certificates, dual-kernel theorem, and controls](weighted-automata-minimum-cost/README.md)

A Hankel minor and a checked equivalent model close the state count at **2** for a five-state input. A single weight change of `1/10^24` raises the exact minimum to **3**. [Minimized models, lower witnesses, and independent oracle](weighted-automata-minimization/README.md)

Two periodic models distinguish signed and nonnegative state counts at **3 vs 4** and **6 vs 10**. The second lower witness covers a block with no zero entries. [Nonnegative realizations and scope controls](weighted-automata-nonnegative/README.md)

Trace lower bounds on the same selected blocks certify **4** and **8** states where pairwise separation fails. The earlier boundary closes, and the higher-leakage control retains **[3, 4]**. [Trace evidence and controls](weighted-automata-trace/README.md)

A new two-stage series closes **[5, 6]** at **6** using automatically discovered nonuniform trace weights. Its wide-input variant also closes with an exact small margin. [Weight discovery and all uniform matchings](weighted-automata-trace-discovery/README.md)

Both kernels check exact automata input bytes and minimum cost **3**. A rational edit changes the minimum to **0**, and comparison rejects the original proof on those changed bytes. [Canonical automata evidence](weighted-automata-wire/README.md)

The shifted trace closes the four-phase leakage control at **4**. On a new reflection pair it detects the obstruction only after composing the two letters. The higher-period case retains **[5, 6]**. [Shifted words and scope controls](weighted-automata-shift/README.md)

Weighted word expressions reuse the same all-word invariant and least-cost counterexample checks. The ordered `ab` coefficient detects an edit invisible to the commutative projection. [Expression cases](weighted-automata-cauchy/README.md)

Proper repetition computes the empty coefficient exactly and checks the compiled automata with an all-word span. [Repetition and cancellation](weighted-automata-star/README.md)

Canonical word expression preparation connects the exact serialized query to typed compiler semantics and an all-word kernel result. [Canonical inputs and replay](weighted-automata-compiler/README.md)

Reachable prefix links retain the same all-word invariant while making wide rational basis certificates fit the offline packet cap. [Wide automata](weighted-automata-compact/README.md)

A bounded equivalent output limits the contribution of extra states to a shifted trace. The new holdout closes a previously loose interval and a genuinely amplifying control rejects the bounded rule. [Bounded trace cases](weighted-automata-bounded-trace/README.md)

The exact expression verifier handles rational reciprocals with nonzero empty coefficients and catches a change in factor order. [Reciprocal evidence](weighted-automata-inverse/README.md)

A tight finite witness horizon combines the rank argument with exact tagged span replay at full width. [Length-31 witness](weighted-automata-horizon/README.md)

Labeled DAG path profiles transfer graph multiplicities to the automata checker. A reversed-space span is smaller on the original problem and a frozen holdout. [Graph transfer](weighted-automata-labeled-dag/README.md)

Tagged prefix links reuse the least-cost invariant when dense rational coefficients exceed the byte limit. [Wide least-cost comparison](weighted-automata-compact-cost/README.md)

A rational potential certifies a faster decay rate even after diagonal scaling. The normalized trace uses it to close the exact state interval. [Weighted growth](weighted-automata-growth-trace/README.md)

Matching pairwise cost spectra and first-collision profiles can hide conflicting route choices in a three-commodity DAG. [Three-pair counterexample](three-pair-marginals/README.md)

## Independent replay

The original image IDs are recorded in the two plans. The checkers verify the frozen packet and source hashes. For a fresh reproduction, run the checks below using images built from the specified source. Pass the historical image ID to the runner as a packet binding. Docker chooses the actual image by the tag passed to `docker run`. A rebuild can have a different image ID because the base tag, image metadata, and build date can change. The outputs are reproducible from the frozen responses. Generating new agent responses is a fresh trial.

Run from the root of a checkout containing this evidence directory in PowerShell. Docker Desktop needs to be running in Linux mode. Only image provisioning needs internet.

```powershell
git fetch origin refs/pull/37/head
git worktree add --detach ../truth-harness-assignment-base 077129bebe28d494a6baf5bf4d455165a6d488d3
docker build --target dev -t truth-harness:assignment-evidence ../truth-harness-assignment-base
docker build --target dev -t truth-harness:flow-evidence .

$flags = @('run','--pull=never','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges')
$assignment = (Resolve-Path evidence/assignment-transfer).Path
$assignmentBinding = (Get-Content -Raw (Join-Path $assignment 'freeze.json') | ConvertFrom-Json).image
docker @flags truth-harness:assignment-evidence node tools/weighted-assignment-handoff.mjs replay fixtures/assignments/weighted-handoff-query.json fixtures/assignments/weighted-handoff-submission-v1.json
docker @flags --mount "type=bind,source=$assignment,target=/workspace/evidence/assignment-transfer,readonly" `
  truth-harness:assignment-evidence node evidence/assignment-transfer/study.mjs score $assignmentBinding

$flow = (Resolve-Path evidence/capacitated-routing).Path
$flowBinding = (Get-Content -Raw (Join-Path $flow 'plan.json') | ConvertFrom-Json).image
docker @flags truth-harness:flow-evidence node evidence/capacitated-routing/trial.mjs score $flowBinding
docker @flags truth-harness:flow-evidence node evidence/capacitated-routing/resume.mjs score $flowBinding
```

The checked-in records preserve the frozen bytes. The capacity-change source was reviewed at commit `986bd7ea9ad80b51afe48baffb3db86753d2f94f`. The original exact assignment checker sources are part of [PR #37](https://github.com/undergroundrap/truth-harness/pull/37). The verifier checks eligible input and certificate claims. It has no kernel-backed admission for the general reductions.
