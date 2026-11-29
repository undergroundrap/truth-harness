# Results and evidence

Truth Harness publishes formal proof artifacts, exact instance checks, and agent trials. Each result links to its scope and a way to inspect or replay the evidence.

## Formal statements

The recorded least-cost deterministic-automata theorem passed both Lean and NanoDa on the bundled statements. The saved receipt names the exact theorems and records rejection of a different statement and an unfinished proof. [Accepted theorem receipt](../fixtures/weighted-paths/automata-cost-theorem-receipt-golden.json) · [Formal statement and replay](LEAST_COST_DISTINGUISHING_INPUT.md#replay)

| Fixed proof replay | Scope |
| --- | --- |
| [Prefix-range sum](LEAN_PROOF_LANE.md#independent-checker-pilot) | Subtracting two prefix sums gives the half-open slice sum for an integer list and ordered indices. |
| [BFS certificate soundness](BFS_CERTIFICATE.md#lean-soundness-theorem) | Unit-edge distance labels identify exact distances and unreachable vertices under the certificate conditions. |
| [Weighted path certificate soundness](WEIGHTED_PATH_CERTIFICATE.md#offline-lean-replay) | Ranked predecessors and edge bounds certify nonnegative weighted distances, including zero-weight cycles. |
| [Assignment and Hall witness soundness](EXACT_ASSIGNMENT_CERTIFICATES.md#replay-the-general-theorem) | Tight feasible assignments meet their dual lower bound. A deficient row set certifies infeasibility. |
| [Adjacent lift inequality](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) | Two distinct integer positions that start in order stay ordered after steps of zero or one, provided their destinations differ. The separate-container checker replays the formal lemma with Lean and NanoDa. |
| [Cyclic-order preservation](CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-cyclic-order) | A finite collision-free ring schedule that changes the label order requires a transition other than staying or advancing one position. The theorem reuses the adjacent-lift lemma and covers wraparound. |
| [Ring routing cost lower bound](CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-the-cost-bound) | For an order-changing schedule, signed move costs that meet the transition floors and deviation surcharge sum to at least the floors for all pairs plus one surcharge. |
| [Ring endpoint order test](CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-the-endpoint-test) | Different label arrays sorted by forward offset give valid lifts at the sources and rule out lifts in that label order at the targets. |
| [Typed layered ring bound](CYCLIC_ORDER_ROUTING_BOUNDS.md#kernel-replay-of-the-typed-graph) | Arc membership, collision-free paths, different endpoint orders, and the two computed minima imply the signed routing lower bound. |
| [Four-route triple projection](CYCLIC_ORDER_ROUTING_BOUNDS.md#four-route-triple-projection) | If the endpoint order changes on every triple, two distinct labels must deviate and the signed bound counts two surcharges. |
| [Paid-arc reachability](CYCLIC_ORDER_ROUTING_BOUNDS.md#reachable-deviation-surcharges) | Every arc used by a typed path passes both its own source-prefix and target-suffix reachability tests. |
| [Weighted cyclic-order bound](CYCLIC_ORDER_ROUTING_BOUNDS.md#weighted-cyclic-order-surcharges) | A changed projected triple forces a deviation. Agreement on all retained triples is equivalent to agreement from one retained anchor. |
| [Whole-route category bound](CYCLIC_ORDER_ROUTING_BOUNDS.md#whole-route-surcharges) | The layered two-state cost recurrence bounds the paid cost of every typed prefix in its own deviation category. |
| [Vertex price deduction](CYCLIC_ORDER_ROUTING_BOUNDS.md#vertex-price-certificates) | A collision-free family pays each nonnegative arrival price at most once. Subtracting the full price sum transfers the priced lower bound to the original graph. |
| [Mixture ceiling for vertex prices](CYCLIC_ORDER_ROUTING_BOUNDS.md#certify-a-price-ceiling) | If a weighted family of relaxed paths meets capacity on average, its mean original cost caps every admissible vertex-price lower bound. |
| [Vertex-split tree composition](CYCLIC_ORDER_ROUTING_BOUNDS.md#split-on-vertex-visits) | Every disjoint schedule satisfies one leaf's visit constraints. The minimum finite leaf bound holds for all schedules. |
| [Forced routing separators](CYCLIC_ORDER_ROUTING_BOUNDS.md#compose-bounds-at-forced-separators) | Unique per-label reachability at an interior layer fixes each feasible family's positions. Bounds on the adjacent slices add. |
| [Ambiguous routing separators](CYCLIC_ORDER_ROUTING_BOUNDS.md#compose-bounds-at-ambiguous-separators) | A minimum-cost chain through finite interface tables bounds every compatible sequence when each entry is a sound slice bound. |
| [First collisions and cost counts](DISJOINT_DAG_COST_SPECTRA.md) | Earliest shared vertices partition intersecting route pairs. Later suffixes preserve the first collision, and signed-cost convolution counts concatenations. |
| [Truncation of signed-cost counting](DISJOINT_DAG_COST_SPECTRA.md#check-a-cost-ceiling) | Potential shifts telescope to an endpoint quantity. Truncating nonnegative factors preserves all coefficients through the cutoff. |
| [Optimal route witness recovery](DISJOINT_DAG_COST_SPECTRA.md#recover-and-check-an-optimal-path-pair) | A rejected single-edge deletion stays rejected as the candidate graph shrinks. The remaining paths replay independently. |
| [Optimum for concrete graph and witness bytes](DISJOINT_DAG_COST_SPECTRA.md#bind-an-optimum-proof-to-concrete-input) | Both kernels check exact canonical serialization, a paid path witness, and the matching lower bound derived from vertex potentials. |
| [Equivalence of rational weighted automata](WEIGHTED_AUTOMATA_EQUIVALENCE.md) | Both kernels verify the signed block reduction and the matrix conditions that imply equality on every word. |
| [Minimum-cost distinction of rational automata](WEIGHTED_AUTOMATA_EQUIVALENCE.md#minimum-cost-distinction) | Both kernels verify the tagged span proof that a distinguishing word has minimum external letter cost. |
| [Hankel lower bound for rational automata](WEIGHTED_AUTOMATA_EQUIVALENCE.md#minimum-state-realizations) | Both kernels verify that a finite invertible Hankel minor forces any equivalent matrix model to have at least that many states. |
| [Nonnegative state lower bound](WEIGHTED_AUTOMATA_EQUIVALENCE.md#nonnegative-state-bounds) | Both kernels verify a crossed-product criterion that forces distinct contributing states in any equivalent nonnegative model. |
| [Nonnegative trace state lower bound](WEIGHTED_AUTOMATA_EQUIVALENCE.md#trace-lower-bounds) | Both kernels verify that the trace and trace of the square of a scaled Hankel block impose a lower bound on every nonnegative equivalent model. |
| [Concrete automata input and minimum cost](WEIGHTED_AUTOMATA_EQUIVALENCE.md#prove-a-canonical-cost-query) | Both kernels check exact input and certificate serialization, both rational outputs, and the minimum word cost. |
| [Shifted transition trace](WEIGHTED_AUTOMATA_EQUIVALENCE.md#shifted-transition-trace) | Both kernels verify the trace obstruction to a nonnegative realization at the minimum signed dimension. |
| [Weighted expression operations](WEIGHTED_AUTOMATA_EQUIVALENCE.md#verify-weighted-word-expressions) | Both kernels verify direct sums and the Cauchy product that preserves letter order and allows empty factors. |
| [Proper weighted repetition](WEIGHTED_AUTOMATA_EQUIVALENCE.md#repeat-proper-word-expressions) | Both kernels verify the feedback construction against segmentation into nonempty words. |
| [Typed word expression compiler](WEIGHTED_AUTOMATA_EQUIVALENCE.md#bind-expression-proofs-to-canonical-input) | Lean and NanoDa verify compositional compiler semantics and a canonical query’s all-word equality. |
| [Nonnegative matrix entry sandwich](WEIGHTED_AUTOMATA_EQUIVALENCE.md#bound-the-extra-states-from-bounded-output) | Both kernels verify that one nonnegative transition contribution is bounded by the entire weighted output. |
| [Reachable observation projection](WEIGHTED_AUTOMATA_EQUIVALENCE.md#bound-the-extra-states-from-bounded-output) | An invertible Hankel minor yields an onto rational projection that commutes with all shifts on reachable linear combinations. |
| [Rational word-series inverse](WEIGHTED_AUTOMATA_EQUIVALENCE.md#check-reciprocals-of-word-expressions) | Both kernels verify both inverse identities under a nonzero empty coefficient. |
| [Finite weighted witness horizon](WEIGHTED_AUTOMATA_EQUIVALENCE.md#check-when-a-distinguishing-word-must-exist) | Both kernels bound the length of a shortest nonzero word and a shortest cheapest one by independence of prefix rows. |
| [Labeled graph path series](WEIGHTED_AUTOMATA_EQUIVALENCE.md#reuse-weighted-automata-on-labeled-graph-paths) | Both kernels verify adjacency aggregation and reversal of word semantics. |
| [Weighted series growth](WEIGHTED_AUTOMATA_EQUIVALENCE.md#calibrate-shifted-traces-with-a-weighted-growth-bound) | Both kernels check the weighted output bound and its transfer to the contribution of a prefix, middle transition, and suffix. |
| [Three-route Boolean compatibility](DISJOINT_DAG_COST_SPECTRA.md#check-where-pairwise-cost-spectra-stop-composing) | Both kernels check the Boolean compatibility condition for all three pairs. |

The fixed Lean/NanoDa routes apply to their bundled mathematical statements. Executable checker correctness and general workspace proof admission remain separate obligations. [Proof admission boundary](LEAN_PROOF_LANE.md)

## Exact results to replay

| Result | Evidence |
| --- | --- |
| Shortest paths into assignment | The weighted checkpoint replays at **7**. On held-out cases, the optimum is **11**, a claimed **12** is refuted by a feasible **6**, and shared capacity separates the relaxed **8** from the constrained **11**. [Checkpoint](../evidence/assignment-transfer/checkpoint-docker-receipt.json) · [Held-out replays](../evidence/assignment-transfer/scored-replay.json) |
| Shared-capacity routing | The signed-cost checker verifies integral flow, objective, lower bound, and recovered routes. On the public capacity-change case, exact optima are **9**, **2**, and **2** at successive capacities. [Verifier](CAPACITATED_ROUTING_CERTIFICATES.md) · [Linked replays](../evidence/capacitated-routing/lineage.json) |
| Fixed source-to-destination pairs | A bound join establishes an exact optimum of **6** on one new instance and an interval **[6, 7]** on another. The earlier scope control found an optimum of **8** and a relaxed optimum of **3**. [Bound composition](../evidence/fixed-routing-composition/README.md) · [Earlier scope control](../evidence/capacitated-routing/scored.json) |
| Fixed routing with a unit bottleneck | A source-specific branch bound and the original fixed witness meet at **7** on the previously open bound join. [Bottleneck replay](../evidence/bottleneck-routing/README.md) |
| Interacting routing bottlenecks | Either arc alone leaves **[19, 22]**. Conditioning on both certifies the fixed optimum **22**. One of two fresh submissions replayed end to end. [Double Gate experiment](../evidence/interacting-bottlenecks/README.md) |
| Layered vertex-disjoint routing | Crossed Layers is a constructed instance with an independent lower bound of **12**. Two conditioned Hall witnesses and a disjoint route family certify the optimum **13**. [Crossed Layers replay](../evidence/layered-shortest-paths/README.md) |
| Layer-by-layer routing certificates | In Rotation Lock, all three-step windows fit individually shortest routes. Checking the complete layer states certifies the global optimum **19** and shows infeasibility when the swap edge is removed. [Rotation Lock replay](../evidence/layered-routing-frontiers/README.md) |
| Cyclic-order routing invariant | Ring with Vacancies reaches **42** in both checkers. The invariant scans the arcs and checks a route family with zero joint-state enumeration. The complete checker verifies 963 reachable state entries. [Replay comparison](../evidence/cyclic-order-routing/README.md) |
| Four-label ring reversal | Triple projection closes **[19, 22]** at **22** using zero joint states and a 241-byte upper witness. The complete checker verifies 1,679 state entries. [Replay comparison](../evidence/ring-triple-projection/README.md) |
| Reachable deviation surcharges | Filtering the unusable cheap arc closes **[18, 22]** at **22** for both endpoint controls. A usable cheap arc gives **[18, 20]** and is retained. [Replay comparison](../evidence/ring-reachable-surcharge/README.md) |
| Weighted deviations | Label-specific surcharges close **[8, 15]** at **15** and **[21, 27]** at **27** on two new cases. They also close the earlier usable cheap arc at **20**. [Replay comparison](../evidence/ring-weighted-surcharge/README.md) |
| Whole-route deviation costs | Two-state individual route costs close **[2, 7]** at **7** and **[7, 11]** at **11**, with signed weights and zero joint-state enumeration. [Replay comparison](../evidence/ring-route-cost/README.md) |
| Vertex price certificates | Combining price and order constraints closes **[1, 5]** at **5** on a new swap. A same-order shared vertex also closes at **5**. [Replay comparison](../evidence/ring-vertex-prices/README.md) |
| Automatic vertex price discovery | Independent replay checks the discovered prices 4 and 6 and closes the two-bottleneck optimum at **10**. A cap of 3 leaves **[6, 10]**, and a relaxed family verifies why that cap cannot suffice. [Search and replay](../evidence/ring-price-discovery/README.md) |
| Four-crossing price gap | The complete frontier certifies **8**. A checked mixture of two cost-zero families proves that every admissible vertex-price lower bound is at most **0**. [Counterexample and replay](../evidence/ring-price-ceiling/README.md) |
| Vertex-split routing | A six-leaf policy closes **[0, 8]**. On a new toll-gate case, the best single split gives **3** and seven leaves certify **11**. [Policies and independent replays](../evidence/ring-vertex-splits/README.md) |
| Routing through forced separators | Three segment policies certify **22** with 567 route arc relaxations and 984 reachability arc checks. The flat tree needs 2,981 route arc relaxations. An ambiguous cut is rejected. [Comparison and controls](../evidence/ring-segments/README.md) |
| Routing through ambiguous separators | Separate slice minima give **0**. Matching cut assignments across slices certifies **3**, and a signed control closes at **−4**. The earlier ambiguous cut is resolved at **25**. [Matrix checks and independent frontiers](../evidence/ring-separator-tables/README.md) |
| Signed DAG route counts | A signed non-layered DAG has six vertex-disjoint route pairs. Their costs are **−2, 1, 2, 5**, and the optimum has multiplicity one. [Coefficient replay and oracle](../evidence/disjoint-dag-cost-spectrum/README.md) |
| Low-cost replay on signed DAGs | Reweighting preserves a unique optimum of **−10** under a two-term budget. The full spectrum peaks at 40 terms, and a lower cutoff certifies **−10** as a lower bound. [Signed control and replay](../evidence/disjoint-dag-cost-cap/README.md) |
| Witness recovery from a signed cost count | Both recovery strategies find a disjoint pair at the checked optimum **−5**. Grouped removal takes 17 probes and individual removal takes 58. [Recovered paths, oracle, and controls](../evidence/disjoint-dag-witness/README.md) |
| Concrete signed DAG proof | The exact canonical graph and witness prove optimum **3** in Lean and NanoDa. After a one-unit graph edit the exact optimum is **4**, and the old proof fails against the changed claim. [Concrete proof and controls](../evidence/disjoint-dag-kernel-input/README.md) |
| Rational automata equivalence | A three-row invariant proves all-word equality for two rational models. One changed transition yields **1/6** and **1/4** on `ab`. [Certificates, independent oracle and reuse](../evidence/weighted-automata-equivalence/README.md) |
| Least-cost rational automata distinction | Two-row certificates prove costs **4**, **2**, and **3**, including free prefixes and cancellation of cheaper weighted paths. [Independent oracles and controls](../evidence/weighted-automata-minimum-cost/README.md) |
| Minimal rational automata | A five-state model minimizes to **2** states. An initial weight edit of `1/10^24` exposes a third state, which the exact minor certifies. [Models, minors and replay](../evidence/weighted-automata-minimization/README.md) |
| Nonnegative automata state counts | Two periodic models need **3** and **6** signed states, and **4** and **10** nonnegative states. Every entry of the second lower block is positive. [State certificates and independent oracle](../evidence/weighted-automata-nonnegative/README.md) |
| Trace bounds for nonnegative automata | Selected Hankel blocks close **4** and **8** states after the crossed-entry rule rejects them. A more weakly separated control retains **[3, 4]**. [Frozen comparisons and oracle](../evidence/weighted-automata-trace/README.md) |
| Exact trace weight discovery | On a two-stage series the best uniform trace bound gives **5**. Discovered scaling and exact replay certify **6**, including a variant with a margin below floating-point precision. [Discovery and independent comparison](../evidence/weighted-automata-trace-discovery/README.md) |
| Concrete automata input | The canonical models replay at minimum cost **3**. A one-entry edit creates a free distinction with output **1/9007199254740993**, and the old proof is rejected against it. [Exact bytes, proof sources, and replays](../evidence/weighted-automata-wire/README.md) |
| Shifted trace lower bound | Composing two reflections exchanges a weak lower bound of **2** for an exact nonnegative minimum of **4**. The six-phase control retains **[5, 6]**. [Signed and nonnegative state bounds](../evidence/weighted-automata-shift/README.md) |
| Noncommutative word expressions | The factored and expanded expressions agree on every word. Reversing one term gives **2/21** and **0** on `ab` while preserving the commutative projection. [Exact compilation and controls](../evidence/weighted-automata-cauchy/README.md) |
| Proper weighted repetition | Exact cancellation makes the operand proper. A two-row span verifies the resulting expression on every word. [Frozen cases and controls](../evidence/weighted-automata-star/README.md) |
| Canonical word expression proof | The exact frozen input produces a kernel-checked unfolding identity. Editing the leading coefficient yields an accepted distinction and rejects the old kernel proof. [Inputs and controls](../evidence/weighted-automata-compiler/README.md) |
| Wide rational automata | A 16-row span fits in **3,408 bytes** through prefix links. The 240,614-byte dense serialization exceeds the packet cap. [Size, work, oracle and controls](../evidence/weighted-automata-compact/README.md) |
| Bounded-output shift trace | Output boundedness closes the six-phase gap at **6** and the decaying unary and multiletter holdouts at **7**. The amplifying control rejects the stronger rule. [Proof argument and exact replay](../evidence/weighted-automata-bounded-trace/README.md) |
| Formal rational reciprocals | An exact all-word span certifies reversal of factor order and rejects a zero constant. The wrong order produces a checked `ab` distinction. [Exact cases, oracle and receipts](../evidence/weighted-automata-inverse/README.md) |
| Tight finite witness horizon | The length-31 certificate covers more than **2.1 billion** shorter words with a 31-row span. [Frozen full-width case and controls](../evidence/weighted-automata-horizon/README.md) |
| Labeled DAG path profiles | The exact automata checker compares two different graph layouts. Reversing the first pair cuts equality certificate size from **4,286** to **2,606** bytes. An edited edge first distinguishes at cost **10**. [Graph transfer and holdout](../evidence/weighted-automata-labeled-dag/README.md) |
| Wide least-cost automata | A 31-row prefix-linked witness fits in **8,519 bytes**. The dense 373,476-byte certificate exceeds the limit. The minimum cost is **31**. [Bounds, work and controls](../evidence/weighted-automata-compact-cost/README.md) |
| Weighted growth and shifted trace | A positive norm potential bounds the shift at **1/8** and closes the half-rate series at **7** states. A unit bound leaves **[6, 7]**. [Calibrated evidence](../evidence/weighted-automata-growth-trace/README.md) |
| Three-route cost spectra | The two graphs have the same pair spectra and collision buckets. One admits **two** disjoint triples at signed cost **2** and the other admits none. [Frozen obstruction and replay](../evidence/three-pair-marginals/README.md) |
| Signed cutoff for three routes | The first-event recurrence counts a simultaneous three-route collision once. A two-term cutoff replay certifies the negative-exit optimum **−8** in **270 bytes**. [Frozen controls and joint frontier comparison](../evidence/three-route-cutoff/README.md) |
| Commodity suffix potentials | A 67-vertex signed graph has **32,768** optimal triples at **−8**. The suffix mode reduces coefficient updates from **56,348** to **232** with the same **393-byte** certificate. [Frozen holdout and comparison](../evidence/three-route-suffix-potentials/README.md) |

## What agents demonstrated

- **Transfer to unseen inputs.** Both arms solved the three held-out shortest-path and assignment cases. All six witnesses replayed. Both arms earned the same scores. [Trials and replay](../evidence/README.md#shortest-paths-into-assignment)
- **Reuse across related inputs.** Both arms reused a potential vector across a capacity change. A fresh agent then started from the saved evidence, recognized that the inherited bound had become loose, and repaired the certificate for the next instance. [Continuation record](../evidence/README.md#continue-from-evidence)
- **A scope failure caught by the tool.** One agent recognized the fixed-pair issue in its explanation and still selected aggregate flow. The verifier rejected the choice. [Trial call and response](../evidence/capacitated-routing/feedback.json) · [Scored outcome](../evidence/capacitated-routing/scored.json)
- **Modular reasoning.** Separate agents established lower and upper bounds. A fresh agent used their checked summaries to distinguish an exact closure from an open optimality gap. [Composition experiment](../evidence/fixed-routing-composition/README.md)

## Find a problem or gap

The [coverage key](../evidence/COVERAGE.md) lists stable problem-family IDs, evidence kinds, checked assumptions, and open gaps. It also lists IDs and outcomes from the [public math catalog](../packages/benchmarks/catalog/public-math-problem-catalog.json), [Millennium stress catalog](../packages/benchmarks/catalog/millennium-stress-test-catalog.json), and public trial packets. The [machine-readable index](../evidence/coverage.json) links to these sources for agents and other tools.

The [Ocean Bennett / Truth Harness tally](../evidence/COVERAGE.md#solved-problem-tally) counts distinct published problems with checked answers or refutations. Each counted problem links to its evidence. Follow-up replays share the canonical problem key.

## From a research question to a publication

For a computer science research candidate, state the exact problem and proposed advance before investing in a proof. Search current papers, preprints, and references for equivalent formulations and the closest result. Record the search date, sources, assumptions, and best known bound. Use an existing solution as a reproduction exercise when it can strengthen the harness. Label an original benchmark as a constructed instance.

For a candidate new result, keep a dated contribution record with the claim, proof, counterexample checks, limitations, and replay artifacts. Say exactly what would advance the closest prior work and seek independent technical review. Record Ocean Bennett’s contributions and credit other contributors and cited authors for their specific roles. Describe material AI assistance in the manuscript.

When the result is ready for public review, publish the claim, proof, and reproducible evidence in the repository. Use the same packet to prepare a manuscript for a venue that reaches researchers in the relevant area.

## Where evidence lives

- `evidence/` holds public result packets with inputs, provenance, assumptions, dependency links, raw outputs, failures, and replay instructions. The [routing packets](../evidence/README.md) include the original preregistrations and saved receipts.
- `docs/examples/` and `fixtures/` hold source statements, proofs, and reusable test inputs. Verifiers live in `tools/` and the runtime packages.
- `packages/benchmarks/catalog/` owns the externally sourced problem statements, outcomes, and per-problem checker boundaries. When adding a public result, link its canonical record from `evidence/coverage.json` and regenerate the coverage page with `node tools/evidence-coverage.mjs --write`.
- `.truth-harness/` holds private workspace evidence and runbooks. Publication starts with a reviewed selection of files for the public packet.
