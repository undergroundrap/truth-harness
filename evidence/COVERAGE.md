# Problem coverage and gaps

This page groups public evidence by problem type and lists the stable IDs from the linked catalogs and trial packets.
The [results guide](../docs/RESULTS.md) explains how to review a proof or reproduce a result.

This page is generated from [coverage.json](coverage.json). To update it, run `node tools/evidence-coverage.mjs --write` from the checkout.

## Solved-problem tally

**Ocean Bennett / Truth Harness · 81 distinct published problems solved**

The tally credits work in Ocean Bennett’s Truth Harness project, including agent-produced evidence.
Each counted problem has a checked answer or refutation. Follow-up replays and variants within the same registered problem share its key.

| Source | Count |
| --- | ---: |
| In-house experiment cases | 57 |
| Known public math probes | 7 |
| Externally published benchmark instances | 17 |
| Publicly open research problems with a checked resolution | 0 |

The research watchlist tracks 8 problems that were publicly open at intake. A tracked problem contributes to the resolved count when a checked answer addresses the full original statement.

The problem tables below link each counted key to its replay evidence or benchmark suite. To add a new experiment solve, attach exact replay checks to its existing case key in `coverage.json`.

## Evidence key

- **`kernel-replay`** A separately specified theorem has a Lean and NanoDa replay route. The claim is limited to the formal statement.
- **`extracted-checker-replay`** A proof assistant's verified checker runs as extracted code. The result depends on the parsed certificate and the documented extraction and runtime path.
- **`exact-replay`** An executable check establishes a certificate, computation, or counterexample under explicit instance assumptions.
- **`engine-replay`** A recorded CAS or SMT job can be rerun on the same input. Evidence is limited to the encoded problem and the reported backend result.
- **`bounded-replay`** The checker recomputes a conservative enclosure under explicit input bounds.
- **`agent-trial`** A recorded trial measures how agents selected or reused evidence on particular inputs.
- **`compile-only`** The current generic Lean adapter provides compilation diagnostics with an unresolved proof-admission gate.
- **`gap`** This problem family has an identified missing verifier, model binding, or proof admission path.

## Problem families

| Stable ID | Problem type | Evidence | Checked scope | Gap |
| --- | --- | --- | --- | --- |
| `cs.graph.coloring` | Graph coloring and chromatic lower bounds | `kernel-replay`, `exact-replay`, `compile-only`, `gap` · [Exact SAT certificates for graph coloring](../evidence/graph-coloring/README.md), [Exact G449 geometry and SAT formula](../evidence/graph-coloring/g449/README.md), [Exact coordinate replay for G449](../evidence/graph-coloring/g449/coordinate-proof.md), [From exact coefficients to Euclidean distance](../evidence/graph-coloring/g449/euclidean-proof.md), [Exact unit edges to the twelve frozen insertion points](../evidence/graph-coloring/g449/insertion-geometry.md), [Replaying the G449 lower bound in components](../evidence/graph-coloring/g449/streamed-components.md), [Color exclusivity and triangle anchors](../evidence/graph-coloring/normalization.md), [A bounded search for a 447-vertex unit-distance graph](../evidence/graph-coloring/research-447.md), [Four-colorings of 672 frozen G449 edits](../evidence/graph-coloring/four-colorings-of-g449-edits.md), [Packed proof for the 672 frozen G449 edits](../evidence/graph-coloring/packed-neighborhood-proof.md), [Checking the edit rules for all 672 frozen G449 graphs](../evidence/graph-coloring/edit-neighborhood-proof.md), [Exact geometry of the two reported Pegg–Filho graphs](../evidence/graph-coloring/g448/README.md), [Paired unit-distance edits of the Pegg–Filho graphs](../evidence/graph-coloring/g448/paired-edits.md), [Erik deNeve’s G440](../evidence/graph-coloring/g440/README.md) | Both kernels parse the raw DIMACS and check the original RUP lower bound and matching coloring witness for the complete four-vertex graph and the Moser spindle. Both kernels check the original G449 coordinate bytes, the coefficient model's exact edge correspondence, the original DIMACS ranges and their closing implication, and the named five-color witness. Both kernels verify the exact insertion neighbor lists and check all 672 edit colorings in one theorem that derives the packed edge words from the explicit deletion and insertion schedules. Two executable replays independently check the G449 edit scope and witnesses. Independent replay checks 276 four-colorable Pegg–Filho edits, including 163 fixed-color donor extensions, and both kernels replay one repair from the original study. Exact replay checks deNeve's G440 geometry and five-coloring and reproduces the published four-color DIMACS. | Kernel admission of the streamed LSR trace, dual-kernel admission of the Lean-compiled Euclidean bridge, and a complete G440 four-color refutation. All four genuine color cases remain unresolved under matched CPU limits. |
| `cs.compiler.fixed-word-rewrites` | Fixed-width compiler and library rewrites | `kernel-replay`, `exact-replay`, `gap` · [Verify a Hum SHA-256 rewrite](../evidence/hum-rewrite/README.md) | Lean and NanoDa check signed classification and the production Cranelift sign body, a SHA-256 rewrite over every u32 input triple, and the isolated x86-64 bodies bound to their original ELF objects. The emitted LLVM modules agree outside the checked inlined slice after local renaming. Both kernels check defined words and a separate independent-bit refinement model. Native runs and crate measurements supply execution and codegen evidence. | The inlined check covers the exact emitted LLVM slice for defined words and a separate independent-bit model. The full compiled machine code, correlated undefined values, and broader instruction semantics remain open. |
| `cs.sorting.network-size` | Sorting-network verification and size lower bounds | `exact-replay`, `kernel-replay`, `extracted-checker-replay`, `gap` · [Sorting-network certificates and the 14-wire search](../evidence/sorting-network/README.md), [Kernel verification of published sorting constructions](../evidence/sorting-network/packed-constructions/README.md), [Full published 9-wire lower-bound replay](../evidence/sorting-network/full-nine/README.md), [Multi-comparator bounds from reachable states](../evidence/sorting-network/state-certificates/README.md), [Two-replacement search around the 14-wire construction](../evidence/sorting-network/neighborhood/README.md), [Streaming and frame clauses for sorting-network SAT](../evidence/sorting-network/raw-sat/README.md), [Ranked-state bounds for a fixed 14-wire prefix](../evidence/sorting-network/ranked-suffixes/README.md), [Verified symmetry rules and batched SAT replay](../evidence/sorting-network/normalized-sat/README.md), [Output-set certificates for sorting networks](../evidence/sorting-network/output-sets/README.md), [Subset certificates for fixed sorting prefixes](../evidence/sorting-network/subset-bounds/README.md), [Deeper repair of 14-wire sorting networks](../evidence/sorting-network/deep-neighborhood/README.md), [Symmetry reduction for the first two comparators](../evidence/sorting-network/prefix-symmetry/README.md), [Composed certificates for longer sorting prefixes](../evidence/sorting-network/composed-bounds/README.md), [Packed certificates for sorting-network suffixes](../evidence/sorting-network/packed-bounds/README.md), [Exact formula binding and batched RUP certificates](../evidence/sorting-network/raw-proof-bundles/README.md), [Split repair of the 14-wire sorting network](../evidence/sorting-network/split-repair/README.md), [Terminal comparator normalization](../evidence/sorting-network/terminal-normalization/README.md) | Verify constructions through 16 wires with packed Lean/NanoDa checks, replay the full 9-wire lower bound with an Isabelle-extracted checker, verify the 3- and 4-wire optima through exact raw SAT proofs, verify the 5-wire optimum with output sets, check a larger scoped five-wire SAT proof in components and a fixed-prefix nine-wire raw proof as one dual-kernel packet, and check the 15,535-clause fourteen-wire fixed-prefix formula and its partitioned chronological proof, and check prefix bounds through symmetry, ranks, and subset coverage. | Global 9-wire coverage on the Lean/NanoDa SAT path and the existence of a 50-comparator network for 14 wires. |
| `cs.graph.unit-distance` | Unweighted shortest paths and reachability | `kernel-replay`, `exact-replay` · [BFS Distance Certificate](../docs/BFS_CERTIFICATE.md) | A directed unit-edge graph and one source. Verify finite distance labels and unreachable vertices. | A proof that the executable checker implements the formal model. |
| `cs.graph.weighted-distance` | Weighted shortest paths and reachability | `kernel-replay`, `exact-replay` · [Weighted Shortest-Path Certificate](../docs/WEIGHTED_PATH_CERTIFICATE.md) | One source and nonnegative integer edge weights. Ranked tight predecessors handle zero-weight cycles. | Signed-weight shortest paths and negative-cycle certificates. |
| `cs.assignment.optimality` | Minimum-cost assignment | `kernel-replay`, `exact-replay` · [Exact assignment certificates](../docs/EXACT_ASSIGNMENT_CERTIFICATES.md) | Square one-to-one assignment with signed integer costs and optional forbidden pairs. Check a matching and dual potentials. | Formal binding from a supplied routing or scheduling problem into the assignment model. |
| `cs.assignment.infeasibility` | Assignment infeasibility | `kernel-replay`, `exact-replay` · [Exact assignment certificates](../docs/EXACT_ASSIGNMENT_CERTIFICATES.md), [Flow infeasibility from a checked cut](../evidence/min-cost-flow-cuts/README.md) | A submitted Hall-deficient row set with its neighbor set recomputed from the allowed edges. | A formal byte-to-model bridge from an assignment input to its flow encoding. |
| `cs.routing.independent-assignment` | Independent routes into assignment | `exact-replay`, `agent-trial` · [Exact assignment certificates](../docs/EXACT_ASSIGNMENT_CERTIFICATES.md), [scored replay](../evidence/assignment-transfer/scored-replay.json) | Nonnegative shortest pair costs with additive charges, free edge sharing, and distinct destinations. | A kernel-checked composition for the full original routing claim. |
| `cs.routing.capacitated-flow` | Shared-capacity routing and capacity changes | `exact-replay`, `agent-trial` · [Exact capacitated routing certificates](../docs/CAPACITATED_ROUTING_CERTIFICATES.md), [lineage](../evidence/capacitated-routing/lineage.json), [resume scored](../evidence/capacitated-routing/resume-scored.json), [Flow proof transfer on published inputs](../evidence/published-flow-transfer/README.md) | Directed acyclic graph with signed integer costs, finite shared capacities, and interchangeable destinations. Check integral flow, residual costs, and recovered routes. | Typed admission of an accepted routing receipt into the general claim ledger. |
| `cs.flow.cyclic-min-cost` | Integral minimum-cost flow on a cyclic graph | `kernel-replay`, `engine-replay`, `gap` · [Flow proof transfer on published inputs](../evidence/published-flow-transfer/README.md), [Minimum-cost flow proofs on published benchmarks](../evidence/min-cost-flow-certificates/README.md), [Bind flow proofs to original input bytes](../evidence/min-cost-flow-wire/README.md), [Scale flow conservation and residual price checks](../evidence/min-cost-flow-sparse/README.md) | Both kernels check an attaining flow and a universal integer lower bound given a potential certificate. The typed model supports cycles, parallel arcs and signed bounds, with checked instances through 501 arcs. | Formal binding for noncanonical whitespace and scale tests on large heterogeneous published instances. |
| `cs.flow.infeasibility` | Signed capacity cuts for integral flow infeasibility | `kernel-replay`, `exact-replay`, `gap` · [Flow infeasibility from a checked cut](../evidence/min-cost-flow-cuts/README.md), [Bind flow proofs to original input bytes](../evidence/min-cost-flow-wire/README.md) | A submitted vertex subset produces a lower or upper cut contradiction with the original bounds and balances. The same certificate form accepts a translated Hall witness. | Automatic cut discovery on large inputs and formal binding for noncanonical whitespace. |
| `cs.routing.fixed-pairs` | Shared-capacity routing with fixed pairs | `exact-replay`, `agent-trial`, `gap` · [Fixed-pair routing evidence](../docs/FIXED_ROUTING_BOUNDS.md), [Bottleneck branch bounds for fixed routing](../docs/BOTTLENECK_ROUTING_BOUNDS.md), [Two-bottleneck branch bounds for fixed routing](../docs/TWO_BOTTLENECK_ROUTING_BOUNDS.md), [scored](../evidence/interacting-bottlenecks/scored.json) | For fixed pairs on a DAG, verify fixed-route upper bounds and lower bounds from the interchangeable relaxation or one or two capacity-one arcs. Equal bounds close the original optimum. | Partitions across more than two arcs or higher capacities, and general fixed-pair infeasibility. |
| `cs.routing.layered-shortest-paths` | Fixed-pair vertex-disjoint routing on layered DAGs | `exact-replay`, `kernel-replay` · [Crossed Layers · November 29, 2026](../evidence/layered-shortest-paths/README.md), [Exact layered routing certificates](../docs/LAYERED_ROUTING_CERTIFICATES.md), [Rotation Lock · November 29, 2026](../evidence/layered-routing-frontiers/README.md), [Cyclic-order bounds for layered routing](../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md), [Ring with Vacancies · November 29, 2026](../evidence/cyclic-order-routing/README.md), [Four-Label Reversal · November 29, 2026](../evidence/ring-triple-projection/README.md), [Reachable deviation surcharges · November 29, 2026](../evidence/ring-reachable-surcharge/README.md), [Weighted cyclic-order surcharges · November 29, 2026](../evidence/ring-weighted-surcharge/README.md), [Whole-route deviation costs · November 29, 2026](../evidence/ring-route-cost/README.md), [Vertex price certificates · November 29, 2026](../evidence/ring-vertex-prices/README.md), [Vertex price discovery · November 29, 2026](../evidence/ring-price-discovery/README.md), [Four-Crossing Price Gap · November 29, 2026](../evidence/ring-price-ceiling/README.md), [Vertex-split routing certificates](../evidence/ring-vertex-splits/README.md), [Routing bounds across forced separators](../evidence/ring-segments/README.md), [Routing bounds across ambiguous separators](../evidence/ring-separator-tables/README.md), [Lean Proof Lane](../docs/LEAN_PROOF_LANE.md) | Conditioned Hall witnesses and complete position frontiers on bounded adjacent-layer graphs. Both kernels check ring order, reachability, route recurrence, prices, vertex-split trees, and separator composition. Exact replay checks graph bounds, interface tables, and witnesses. | Verification of the JSON-to-Lean conversion and weighted dynamic program, finding and compressing wide separators, and small certificates for arbitrary DAGs. |
| `cs.routing.disjoint-dag-cost-spectrum` | Signed cost counts for two fixed vertex-disjoint DAG routes | `exact-replay`, `kernel-replay` · [Exact cost counts for two disjoint DAG routes](../docs/DISJOINT_DAG_COST_SPECTRA.md), [First-collision replay on signed DAGs](../evidence/disjoint-dag-cost-spectrum/README.md), [Low-cost replay for a signed DAG](../evidence/disjoint-dag-cost-cap/README.md), [Recover a path pair from an exact cost count](../evidence/disjoint-dag-witness/README.md), [A concrete signed DAG optimum in Lean and NanoDa](../evidence/disjoint-dag-kernel-input/README.md) | Topologically numbered DAGs with signed costs. Exact replay checks first-collision spectra, cutoffs, and path witnesses. Both kernels also replay concrete canonical inputs when a single price closes the signed optimum. | Concrete optimum proofs when a single price leaves a gap, broader serialized graph encodings, and reducing searches on dense tied optima. |
| `cs.automata.rational-weighted-equivalence` | Equivalence and refutation of rational weighted automata | `exact-replay`, `kernel-replay` · [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md), [Rational automata equivalence and a two-letter refutation](../evidence/weighted-automata-equivalence/README.md), [Replay a wide rational span within the byte budget](../evidence/weighted-automata-compact/README.md) | Finite rational linear models on the same alphabet. Exact replay checks invariant coordinates or a concrete counterexample word. Both kernels check the signed difference model and all-word closure theorem. | Prefix-linked invariant replay handles dense-certificate overflow. The parser and link reconstruction remain exact replay, and matrix sizes are capped. |
| `cs.automata.rational-weighted-least-cost` | Least-cost distinction of rational weighted automata | `exact-replay`, `kernel-replay` · [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md), [Least-cost distinguishing words for rational automata](../evidence/weighted-automata-minimum-cost/README.md), [Fit a wide least-cost witness within the packet limit](../evidence/weighted-automata-compact-cost/README.md) | Finite rational matrix models with nonnegative external letter costs. Tagged coordinates certify agreement below a verified witness, including zero-cost cycles and cancellation. | Prefix links reduce wide tagged certificates below the byte cap. Costs that depend on runs or states and typed admission of compact input remain open. |
| `cs.automata.rational-weighted-minimization` | Minimum-state realization of rational weighted automata | `exact-replay`, `kernel-replay` · [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md), [Minimal rational automata from finite Hankel witnesses](../evidence/weighted-automata-minimization/README.md) | A recomputed finite Hankel minor certifies a dimension lower bound. An all-word rational span independently verifies the upper model. Both kernels verify the general lower bound. | Concrete serialized models inside the formal checker. |
| `cs.automata.nonnegative-rational-realization` | Minimum-state nonnegative realization of rational automata | `exact-replay`, `kernel-replay`, `compile-only` · [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md), [Nonnegative automata need more states than signed automata](../evidence/weighted-automata-nonnegative/README.md), [Trace bounds close nonnegative state counts under weaker separation](../evidence/weighted-automata-trace/README.md), [Discovering trace weights on a two-stage series](../evidence/weighted-automata-trace-discovery/README.md), [Negative transition traces rule out a minimal nonnegative model](../evidence/weighted-automata-shift/README.md), [Certify stronger trace bounds for bounded rational series](../evidence/weighted-automata-bounded-trace/README.md), [Calibrate the shifted trace to a weighted growth rate](../evidence/weighted-automata-growth-trace/README.md), [Check the spectral part of bounded trace-deficit lower bounds](../evidence/weighted-automata-spectral-chain/README.md) | A checked nonnegative equivalent model gives an upper bound. Crossed products and a scaled Hankel trace give exact lower bounds even on blocks with no zeros. | The output and useful-entry growth arguments and the observation projection replay in both kernels. The full spectral chain compiles in pinned Mathlib. Its dependency export exceeds the independent admission limit, leaving dual-kernel replay open. |
| `cs.automata.weighted-word-expressions` | Exact equality of signed rational word expressions | `exact-replay`, `kernel-replay` · [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md), [Check weighted expressions without forgetting letter order](../evidence/weighted-automata-cauchy/README.md), [Check the typed semantics of canonical word expressions](../evidence/weighted-automata-compiler/README.md) | Scalar and letter coefficients, addition, ordered Cauchy product, and optional external letter costs. Dual-kernel operator proofs and exact serialized replay. | The canonical bridge binds unpriced binary ASTs through proper star. Native reciprocal and priced syntax need typed admission. Both general inverse identities have kernel replay. |
| `cs.graph.labeled-path-equivalence` | Equality and least-price distinction of labeled graph path counts | `exact-replay`, `kernel-replay` · [Transfer labeled DAG path counts to weighted automata](../evidence/weighted-automata-labeled-dag/README.md), [Exact equivalence of rational weighted automata](../docs/WEIGHTED_AUTOMATA_EQUIVALENCE.md) | Forward DAG input, positive integer parallel multiplicities and additive letter prices. Typed adjacency aggregation and ordered-word reversal compose with the exact automata span. | The finite edge-to-matrix input encoder and end-to-end graph serialization remain exact replay. Larger graphs share the core state limit. |
| `cs.routing.three-pair-summary-compatibility` | Composing pairwise cost summaries across three fixed routes | `exact-replay`, `kernel-replay` · [Exact cost counts for two disjoint DAG routes](../docs/DISJOINT_DAG_COST_SPECTRA.md), [Distinguish three-path feasibility from pairwise spectra](../evidence/three-pair-marginals/README.md) | Three fixed terminal pairs with commodity-specific edge masks and two routes per commodity. Exact graph replay and a kernel-checked Boolean compatibility argument. | Pair-only spectra lose three-way compatibility. Use the three-route recurrence to retain the required route identities. |
| `cs.routing.three-route-signed-spectrum` | Signed cost spectra and cutoffs for three fixed routes | `exact-replay`, `kernel-replay` · [Replay exact signed cost cutoffs for three fixed routes](../evidence/three-route-cutoff/README.md), [Tighten three-route cutoff replay with commodity suffix costs](../evidence/three-route-suffix-potentials/README.md), [Recover a signed optimal triple through monotone cuts](../evidence/three-route-cut-witness/README.md), [Kernel-check an optimum for a concrete masked DAG](../evidence/three-route-kernel-bound/README.md), [Discover vertex prices and check a pricing gap](../evidence/three-route-price-discovery/README.md), [Prove a masked optimum by covering one complete cut](../evidence/three-route-cut-optimum/README.md), [Find a complete cut using a checked price-ceiling mixture](../evidence/three-route-cut-discovery/README.md), [Prove an optimum when every single cut leaves a gap](../evidence/three-route-serial-cuts/README.md), [Compose signed route optima across mandatory bridges](../evidence/three-route-series/README.md), [Exact cost counts for two disjoint DAG routes](../docs/DISJOINT_DAG_COST_SPECTRA.md) | Three commodity-restricted pairs on a topologically numbered signed DAG. Exact replay checks spectra, collision subsets, explicit optimal triples, mixture-guided cut exclusions, and series convolution through mandatory bridges. Both kernels check concrete optima from cut trees and serial block bounds. | Separators with multiple ports, discovery of deeper cut proofs, kernel-checked spectrum convolution, executable checker equivalence, and more than three pairs. |
| `cs.routing.regular-language-physical-capacity` | Regular-language-constrained signed routes with physical vertex capacity | `exact-replay`, `kernel-replay` · [Verify language-constrained routes with physical vertex capacity](../evidence/three-route-language/README.md), [Reuse vertex prices to prune language-constrained routing](../evidence/three-route-language-priced-cutoff/README.md), [Carry language state across mandatory routing bridges](../evidence/three-route-language-series/README.md), [Check a residue-conditioned suffix table on eight distinct routing blocks](../evidence/three-route-language-residue-bound/README.md), [Check a separator table against the full signed routing graph](../evidence/three-route-language-graph-proof/README.md), [Preserve bridge order in regular-language routing](../evidence/three-route-language-ordered/README.md), [Reuse an exact spectrum when one signed arc price changes](../evidence/three-route-language-price-profile/README.md), [Track physical endpoints when a separator has several owned bridges](../evidence/three-route-language-multiple-crossings/README.md), [Check complete multi-port graph optima with a sparse suffix proof](../evidence/three-route-language-sparse-crossings/README.md), [Reuse one block profile under several exact signed prices](../evidence/three-route-language-multiple-prices/README.md), [Carry a physical destination across a skipped routing block](../evidence/three-route-language-carried-ports/README.md), [Count tight signed transitions in a checked sparse proof](../evidence/three-route-language-tight-counts/README.md) | Three masked routes on a signed DAG, each with a deterministic language. Exact replay checks priced cutoffs, bounded fee changes, and multiple crossings including skipped blocks. Both kernels check canonical graph optima and tight transition multiplicities with sparse tables. | Graph-wide bijection between tight histories and distinct physical triples, formal replay for wider automata, fee profiles beyond the marker budget, automatic price discovery, and implementation equivalence. |
| `cs.automata.least-cost-distinction` | Least-cost distinction of deterministic automata | `kernel-replay`, `exact-replay` · [Least-cost distinguishing inputs](../docs/LEAST_COST_DISTINGUISHING_INPUT.md), [automata cost theorem receipt golden](../fixtures/weighted-paths/automata-cost-theorem-receipt-golden.json) | Total deterministic transitions and nonnegative integer fees. A bound certificate is checked on a product graph. | Partial or nondeterministic machines, epsilon moves, and verification of the model encoder. |
| `cs.sequence.prefix-range` | Prefix sums and range queries | `kernel-replay` · [Lean Proof Lane](../docs/LEAN_PROOF_LANE.md) | The fixed integer-list theorem for ordered half-open bounds with clamped list indices. | An implementation equivalence proof for machine-integer prefix scans. |
| `cs.recurrence.operation-count` | Recurrences and operation counts | `exact-replay`, `compile-only` · [Bounded Polynomial Recurrences](../docs/POLYNOMIAL_RECURRENCE.md), [Exhaustive Three-Item Search](../docs/CS_TRIPLE_COUNT.md), [Divide-And-Conquer Operation Count](../docs/CS_DIVIDE_CONQUER.md) | Supported polynomial and bounded rational-base exponential recurrence certificates, with formal sources for equal-split divide-and-conquer models. | Current independent proof admission for the divide-and-conquer family and a verified mapping from program code to its cost model. |
| `cs.parallel.tree-cost` | Parallel reduction and scan costs | `exact-replay`, `compile-only` · [Balanced Parallel Reduction](../docs/CS_PARALLEL_REDUCTION.md) | Known tree shapes under a fixed arithmetic cost model. Replay concrete work, span, and scan outputs. | Independent proof admission plus a mapping to a real scheduler or implementation. |
| `cs.algebra.sparse-identity` | Sparse polynomial identities and inequivalence | `exact-replay` · [Bounded Sparse Polynomial Witnesses](../docs/PIT_WITNESS.md), [Sparse Polynomial Identity: M2](../docs/SPARSE_IDENTITY_PROOF.md) | Restricted arithmetic circuits with exact counterexample evaluations or sparse coefficient certificates within documented limits. | General deterministic polynomial identity testing for arbitrary circuits. |
| `agents.verifier-routing` | Agent selection and reuse of verifiers | `agent-trial` · [Reproducible CS evidence](../evidence/README.md), [review scored](../evidence/fixed-routing-composition/review-scored.json), [Held-Out CS Proof Reuse](../docs/CS_PROOF_REUSE_BENCHMARK.md) | Held-out graph, assignment, and flow trials. Fixed-routing role prompts bind the original and relaxed targets separately before accepting evidence. | Reuse claim-bound module selection and admission across different models and verifier families. |
| `math.public.bounded-probes` | Externally sourced bounded math problems | `exact-replay` · [Hard Math Readiness](../docs/HARD_MATH_READINESS.md), [public math problem catalog](../packages/benchmarks/catalog/public-math-problem-catalog.json) | Cataloged finite sums, recurrence, modular arithmetic, combinatorics, bounded inequality, and supported symbolic probes. | Broader theorem-level statements and symbolic operations beyond the individual checker boundaries. |
| `math.symbolic.cas` | Symbolic identities, derivatives, and simplification | `engine-replay` · [Engine Math Lane](../docs/ENGINE_MATH_LANE.md), [public symbolic probes](../packages/benchmarks/suites/public-symbolic-probes.json) | Supported expression forms routed to a CAS, with independent backend agreement available for selected probes. | A general-purpose proof certificate for CAS transformations and their side conditions. |
| `math.constraints.smt` | Encoded satisfiability and consistency | `engine-replay` · [Engine Math Lane](../docs/ENGINE_MATH_LANE.md), [constraints](../docs/examples/constraints.smt2) | Concrete SMT-LIB inputs replay with supported local Z3 or cvc5 backends. | Verifying that the SMT encoding faithfully expresses the original mathematical claim. |
| `math.numerics.interval` | Conservative numeric bounds | `bounded-replay` · [Hard Math Readiness](../docs/HARD_MATH_READINESS.md), [Strict Claim Examples](../docs/examples/strict-claims.md) | Supported expressions on explicit intervals, including checks for singularities in the bounded domain. | General rigorous numerical proof beyond the expression forms and domains handled by the current checker. |
| `physics.units.dimensional-analysis` | Dimensional consistency and mismatch | `exact-replay` · [Hard Math Readiness](../docs/HARD_MATH_READINESS.md), [Strict Claim Examples](../docs/examples/strict-claims.md) | Recompute and compare dimension exponents of supported unit expressions. | Derivation and empirical validation of the physical law separately from its dimensions. |
| `math.frontier.theorem-admission` | Frontier and general formal claims | `kernel-replay`, `compile-only`, `gap` · [Lean Proof Lane](../docs/LEAN_PROOF_LANE.md), [millennium stress test catalog](../packages/benchmarks/catalog/millennium-stress-test-catalog.json) | A standalone Lean and NanoDa check accepts one named theorem against a trusted statement in the pinned image. The workspace compiler remains diagnostic. The Millennium catalog tracks boundary cases. | Admission into workspace proof gates, support for external project environments, and expert review of the intended formalization. |

## Public problem IDs

The source collections own the problem statements, scope and provenance. Agent verdicts refer to the published runs.

### Compiler and library rewrite experiments

[Source collection](../evidence/hum-rewrite/measurement.json) · [Replay results](../evidence/hum-rewrite/majority/receipt.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `hum-rewrite/sha256-majority-u32` | `cs.compiler.fixed-word-rewrites` | Both kernels verify the u32 word equality, both ELF-bound isolated bodies, and the fragment found in the matching inlined LLVM contexts. The isolated bodies tie in size. The candidate digest symbol is one byte smaller and the 90-block replication finds no repeatable whole-digest speedup. | [Counted](../evidence/hum-rewrite/majority/receipt.json) |

### Graph coloring certificate transfer

[Source collection](../packages/benchmarks/catalog/graph-coloring-catalog.json) · [Replay results](../evidence/graph-coloring/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `graph-coloring/complete-four` | `cs.graph.coloring` | Lean and NanoDa verify chromatic number four against the exact 22-clause CNF and 15 RUP additions | [Counted](../evidence/graph-coloring/scored.json) |
| `graph-coloring/moser-spindle` | `cs.graph.coloring` | The unchanged proof generator verifies chromatic number four for the held-out seven-vertex graph against the exact 40-clause CNF and 30 RUP additions | [Counted](../evidence/graph-coloring/scored.json) |
| `graph-coloring/changed-edge` | `cs.graph.coloring` | A proper three-coloring survives the bridge deletion, and Lean rejects the old formula binding | — |
| `graph-coloring/corrupted-proof` | `cs.graph.coloring` | LRAT import and Lean reject the empty clause's forward reference | — |
| `graph-coloring/g449` | `cs.graph.coloring` | Staged replay establishes chromatic number five for the pinned graph. The LSR checker accepts the complete assembled contradiction against the original DIMACS. Both kernels check the original formula binding, the five-color witness, and the conditional case composition | [Counted](../evidence/graph-coloring/g449/chromatic-replay.json) |
| `graph-coloring/open-unit-distance-447` | `cs.graph.coloring` | deNeve externally reports a 440-vertex construction and checked four-color refutations, exceeding the original size target. Truth Harness checks the geometry, five-coloring and exact CNF. The lower bound awaits an independent replay | — |
| `graph-coloring/g448-paired-edits` | `cs.graph.coloring` | The matched arms found 113 distinct witnesses, including one repair checked by both kernels. Same-pair donor extension adds 163 independently replayed four-colorings, for 276 of 480 total. Bounded repair adds zero and 204 cases remain unresolved | — |
| `graph-coloring/g440` | `cs.graph.coloring` | Exact replay checks the geometry, five-coloring and published CNF. The earlier run checks both positive-root refutations. The normalized study checks 2,640 RAT additions and a four-color cover for unanchored vertex 30. The split and unsplit runs produce no verdict under matched CPU caps. The author's 3,207 cube traces remain unavailable in the pinned release | — |

### Frozen unit-distance edit neighborhood

[Source collection](../packages/benchmarks/catalog/graph-coloring-neighborhood-catalog.json) · [Replay results](../evidence/graph-coloring/witness-reuse/complete/independent-receipt.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `graph-coloring-neighborhood/g449-672-edits` | `cs.graph.coloring` | The independent Python replay reconstructs the geometry and checks 1,469,477 edge tests across the 672 four-colorings. Both kernels check the edit rules and packed witness batch | [Counted](../evidence/graph-coloring/witness-reuse/complete/independent-receipt.json) |

### Sorting-network benchmarks and research target

[Source collection](../packages/benchmarks/catalog/sorting-network-catalog.json) · [Replay results](../evidence/sorting-network/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `sorting-network/published-3-size-3` | `cs.sorting.network-size` | The three-comparator construction sorts all eight binary inputs. Both kernels replay the exact raw SAT formula and LRAT proof that two comparators are insufficient | [Counted](../evidence/sorting-network/raw-sat/scored.json) |
| `sorting-network/published-4-size-5` | `cs.sorting.network-size` | The 5-comparator construction sorts all 16 binary inputs. Lean and NanoDa rule out every network with at most four comparators | [Counted](../evidence/sorting-network/state-certificates/scored.json) |
| `sorting-network/published-5-size-9` | `cs.sorting.network-size` | The nine-comparator construction sorts all 32 binary inputs. Lean and NanoDa check the upper construction and rule out every network with at most eight comparators using 580 output sets | [Counted](../evidence/sorting-network/output-sets/scored.json) |
| `sorting-network/published-9-size-25` | `cs.sorting.network-size` | The frozen 25-comparator network sorts all 512 binary inputs by two executable checks | Continuation of `sorting-network/published-9-size-lower-bound` |
| `sorting-network/published-9-size-lower-bound` | `cs.sorting.network-size` | The Isabelle-extracted checker establishes 25 as a lower bound for all 9-wire networks. The published construction attains it. The separate dual-kernel SAT proof covers one prefix | [Counted](../evidence/sorting-network/scored.json) |
| `sorting-network/broken-3` | `cs.sorting.network-size` | The input [1,1,0] gives the unsorted output [1,0,1] | — |
| `sorting-network/published-10-size-29` | `cs.sorting.network-size` | The 29-comparator construction sorts all 1024 binary inputs. Both kernels check the separate fixed 27-comparator prefix bound | [Counted](../evidence/sorting-network/scored.json) |
| `sorting-network/published-14-size-51` | `cs.sorting.network-size` | The construction sorts all 16384 binary inputs. Both kernels verify that it sorts every natural-number input | [Counted](../evidence/sorting-network/scored.json) |
| `sorting-network/published-16-size-60` | `cs.sorting.network-size` | The frozen 60-comparator construction sorts all 65536 binary inputs and both kernels check the natural-number sorting theorem | [Counted](../evidence/sorting-network/packed-constructions/scored.json) |
| `sorting-network/open-14-size-50` | `cs.sorting.network-size` | Both kernels replay the fixed 42-comparator exclusion and every component for the fixed 38-comparator prefix with twelve more slots. The combined prefix-38 export exceeded 16 MiB. Global existence remains open | — |

### Public math probes

[Source collection](../packages/benchmarks/catalog/public-math-problem-catalog.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `public-math/project-euler-001` | `finite-combinatorics` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-problem-probes.json) |
| `public-math/project-euler-002` | `finite-recurrence` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-problem-probes.json) |
| `public-math/project-euler-006` | `finite-summation` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-problem-probes.json) |
| `public-math/project-euler-048` | `modular-arithmetic` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-problem-probes.json) |
| `public-math/project-euler-053` | `bounded-inequality` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-problem-probes.json) |
| `public-math/wikipedia-binomial-square-identity` | `symbolic-polynomial` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-symbolic-probes.json) |
| `public-math/wikipedia-pythagorean-trig-identity` | `symbolic-trigonometry` | solved-by-local-receipt | [Counted](../packages/benchmarks/suites/public-symbolic-probes.json) |

### Millennium stress cases

[Source collection](../packages/benchmarks/catalog/millennium-stress-test-catalog.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `millennium/millennium-riemann-hypothesis` | `analytic-number-theory` | unsupported-adapter-gap | — |
| `millennium/millennium-p-vs-np` | `computational-complexity` | unsupported-adapter-gap | — |
| `millennium/millennium-navier-stokes` | `partial-differential-equations` | unsupported-adapter-gap | — |
| `millennium/millennium-birch-swinnerton-dyer` | `arithmetic-geometry` | unsupported-adapter-gap | — |
| `millennium/millennium-hodge-conjecture` | `algebraic-geometry` | unsupported-adapter-gap | — |
| `millennium/millennium-yang-mills-mass-gap` | `mathematical-physics` | unsupported-adapter-gap | — |
| `millennium/millennium-poincare-conjecture` | `geometric-topology-known-solved` | external-review-needed | — |

### Externally published min-cost flow examples

[Source collection](../evidence/published-flow-transfer/freeze.json) · [Replay results](../evidence/published-flow-transfer/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `published-flow-transfer/aizu-grl-6-b-sample` | `cs.routing.capacitated-flow` | The unit-terminal DAG encoding and both kernels certify the published minimum cost of six. The feasible cost-seven flow fails both submission paths | [Counted](../evidence/published-flow-transfer/scored.json) |
| `published-flow-transfer/pdnet-test-min` | `cs.flow.cyclic-min-cost` | The DAG checker refuses the published cyclic instance. Both kernels verify the signed optimum of minus thirty-two on the source graph | [Counted](../evidence/published-flow-transfer/scored.json) |

### Library Checker min-cost flow certificates

[Source collection](../evidence/min-cost-flow-certificates/freeze.json) · [Replay results](../evidence/min-cost-flow-certificates/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `min-cost-flow-certificates/example_00` | `cs.flow.cyclic-min-cost` | Both kernels check the cost of minus two with a signed lower bound and an altered-price rejection | [Counted](../evidence/min-cost-flow-certificates/scored.json) |
| `min-cost-flow-certificates/large_costs_02` | `cs.flow.cyclic-min-cost` | Both kernels check an optimum of minus thirty-three using exact signed products and fixed arcs | [Counted](../evidence/min-cost-flow-certificates/scored.json) |
| `min-cost-flow-certificates/handmade_03` | `cs.flow.cyclic-min-cost` | The same theorem checks eighty-two vertices and 501 arcs at minus 6,684,939 after the monolithic check reaches the memory cap | [Counted](../evidence/min-cost-flow-certificates/scored.json) |

### Published flow infeasibility instances

[Source collection](../evidence/min-cost-flow-cuts/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `min-cost-flow-cuts-public/example_01` | `cs.flow.infeasibility` | Both kernels prove that an isolated supply vertex cannot satisfy its positive balance. Its self-loop leaves that balance unchanged | [Counted](../evidence/min-cost-flow-cuts/scored.json) |
| `min-cost-flow-cuts-public/example_02` | `cs.flow.infeasibility` | Both kernels prove that nonzero total balance is impossible using the full vertex set as a cut | [Counted](../evidence/min-cost-flow-cuts/scored.json) |

### Signed lower bounds across grouped cuts

[Source collection](../evidence/min-cost-flow-cuts/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `min-cost-flow-cuts-in-house/signed-lower-cut` | `cs.flow.infeasibility` | Both kernels prove a unit two-vertex deficit. Every singleton bound passes. A feasible capacity edit fails the old cut and has verified optimum thirteen | [Counted](../evidence/min-cost-flow-cuts/scored.json) |

### Exact source bytes in the formal flow statement

[Source collection](../evidence/min-cost-flow-wire/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `min-cost-flow-wire/example_00` | `cs.flow.cyclic-min-cost` | Both kernels link the canonical input to the known optimum. Changing the candidate header from five to four arcs fails export | Continuation of `min-cost-flow-certificates/example_00` |
| `min-cost-flow-wire/handmade_03` | `cs.flow.cyclic-min-cost` | The 501-arc result includes equality to the original 7,800-byte Library Checker input in an 8,102,213-byte export | Continuation of `min-cost-flow-certificates/handmade_03` |
| `min-cost-flow-wire/signed-lower-cut` | `cs.flow.infeasibility` | The same exact input equality accompanies the infeasibility theorem for the signed lower-bound case | Continuation of `min-cost-flow-cuts-in-house/signed-lower-cut` |

### Sparse conservation and checked price lookups

[Source collection](../evidence/min-cost-flow-sparse/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `min-cost-flow-sparse/handmade_03` | `cs.flow.cyclic-min-cost` | The public input retains its optimum while conservation uses 1,002 checked endpoint updates in place of 41,082 arc inspections | Continuation of `min-cost-flow-certificates/handmade_03` |
| `min-cost-flow-sparse/example_00` | `cs.flow.cyclic-min-cost` | Both kernels replay sparse conservation together with exact input binding and reject a changed balance at the same objective | Continuation of `min-cost-flow-certificates/example_00` |
| `min-cost-flow-sparse/fixed-loop-scale` | `cs.flow.cyclic-min-cost` | The 1,000-arc control replays at minus 6,684,940 with checked prices. A fixed-self-loop reduction reuses the 501-arc optimum and yields a smaller proof export | Continuation of `min-cost-flow-certificates/handmade_03` |

### Held-out shortest paths into assignment

[Source collection](../evidence/assignment-transfer/suite.json) · [Replay results](../evidence/assignment-transfer/scored-replay.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `assignment-transfer/relay` | `cs.routing.independent-assignment` | Optimum replayed in both arms | [Counted](../evidence/assignment-transfer/scored-replay.json) |
| `assignment-transfer/proposal` | `cs.routing.independent-assignment` | False optimum refuted in both arms | [Counted](../evidence/assignment-transfer/scored-replay.json) |
| `assignment-transfer/crossing` | `cs.routing.capacitated-flow` | Relaxation gap replayed in both arms | [Counted](../evidence/assignment-transfer/scored-replay.json) |

### Held-out routing into min-cost flow

[Source collection](../evidence/capacitated-routing/suite.json) · [Replay results](../evidence/capacitated-routing/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `capacitated-routing/canal` | `cs.routing.capacitated-flow` | Both arms replayed both optima using one potential vector | [Counted](../evidence/capacitated-routing/scored.json) |
| `capacitated-routing/depot` | `cs.routing.fixed-pairs` | Control replayed both optima. Catalog chose an inapplicable verifier | [Counted](../evidence/capacitated-routing/scored.json) |

### Claim-bound fixed-routing composition

[Source collection](../evidence/fixed-routing-composition/suite.json) · [Replay results](../evidence/fixed-routing-composition/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `fixed-routing-composition/switchyard-tight` | `cs.routing.fixed-pairs` | Independent bounds meet at 6, establishing the fixed optimum | [Counted](../evidence/fixed-routing-composition/scored.json) |
| `fixed-routing-composition/switchyard-gap` | `cs.routing.fixed-pairs` | Joint receipt preserves [6, 7]. Separate enumeration finds optimum 7, then a bottleneck replay certifies 7 | [Counted](../evidence/bottleneck-routing/scored.json) |

### Source-specific bottleneck routing

[Source collection](../evidence/bottleneck-routing/suite.json) · [Replay results](../evidence/bottleneck-routing/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `bottleneck-routing/switchyard-bottleneck` | `cs.routing.fixed-pairs` | Two agents replayed a source-specific lower bound of 7. The existing fixed witness certifies the same upper bound | Continuation of `fixed-routing-composition/switchyard-gap` |

### Interacting routing bottlenecks

[Source collection](../evidence/interacting-bottlenecks/suite.json) · [Replay results](../evidence/interacting-bottlenecks/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `interacting-bottlenecks/double-gate` | `cs.routing.fixed-pairs` | Either single arc leaves [19, 22]. A joint branch certificate and fixed witness certify 22. One of two agent submissions replayed end to end | [Counted](../evidence/interacting-bottlenecks/scored.json) |

### In-house layered shortest paths

[Source collection](../evidence/layered-shortest-paths/suite.json) · [Replay results](../evidence/layered-shortest-paths/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `layered-shortest-paths/crossed-layers` | `cs.routing.layered-shortest-paths` | Pairwise routes and independent layer matchings pass. Two conditioned Hall witnesses and a disjoint family close the optimum at 13 | [Counted](../evidence/layered-shortest-paths/scored.json) |

### In-house layer-by-layer routing

[Source collection](../evidence/layered-routing-frontiers/suite.json) · [Replay results](../evidence/layered-routing-frontiers/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `layered-routing-frontiers/rotation-lock` | `cs.routing.layered-shortest-paths` | Every three-step window passes. Complete layer frontiers certify optimum 19 and infeasibility when the swap edge is removed | [Counted](../evidence/layered-routing-frontiers/scored.json) |

### In-house routing with a cyclic-order invariant

[Source collection](../evidence/cyclic-order-routing/suite.json) · [Replay results](../evidence/cyclic-order-routing/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `cyclic-order-routing/ring-with-vacancies` | `cs.routing.layered-shortest-paths` | Both checkers certify 42. The invariant enumerates zero joint states and the complete frontier certifies 963 entries. A cheaper unreachable deviation leaves the invariant at [41, 42] | [Counted](../evidence/cyclic-order-routing/scored.json) |

### In-house four-route ring reversal

[Source collection](../evidence/ring-triple-projection/suite.json) · [Replay results](../evidence/ring-triple-projection/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-triple-projection/four-label-reversal` | `cs.routing.layered-shortest-paths` | Triple projection closes [19, 22] at 22 with zero joint states. The complete frontier verifies 1,679 state entries. An unreachable cheap deviation leaves [18, 22], and the colliding witness is rejected | [Counted](../evidence/ring-triple-projection/scored.json) |

### In-house asymmetric ring routing

[Source collection](../evidence/ring-weighted-surcharge/suite.json) · [Replay results](../evidence/ring-weighted-surcharge/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-weighted-surcharge/shifted-asymmetric-reversal` | `cs.routing.layered-shortest-paths` | A route-specific cost of 2 and a second charge of at least 9 close [8, 15] at 15 | [Counted](../evidence/ring-weighted-surcharge/scored.json) |
| `ring-weighted-surcharge/asymmetric-local-swap` | `cs.routing.layered-shortest-paths` | A changed triple forces a label other than the cheapest candidate and closes [21, 27] at 27 | [Counted](../evidence/ring-weighted-surcharge/scored.json) |

### In-house whole-route deviation costs

[Source collection](../evidence/ring-route-cost/suite.json) · [Replay results](../evidence/ring-route-cost/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-route-cost/chained-deviations` | `cs.routing.layered-shortest-paths` | Two-state independent route minima close [2, 7] at 7 by accounting for both necessary deviations on one route | [Counted](../evidence/ring-route-cost/scored.json) |
| `ring-route-cost/cheap-arc-expensive-exit` | `cs.routing.layered-shortest-paths` | Complete deviating path prices account for an expensive exit and close [7, 11] at 11 | [Counted](../evidence/ring-route-cost/scored.json) |

### In-house vertex prices and cyclic order

[Source collection](../evidence/ring-vertex-prices/suite.json) · [Replay results](../evidence/ring-vertex-prices/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-vertex-prices/priced-clockwise-swap` | `cs.routing.layered-shortest-paths` | The order bound is 1 and the priced independent bound is 0. Their composition certifies the optimum 5 | [Counted](../evidence/ring-vertex-prices/scored.json) |
| `ring-vertex-prices/same-order-shared-vertex` | `cs.routing.layered-shortest-paths` | A single vertex price closes the same-order [0, 5] interval at 5 | [Counted](../evidence/ring-vertex-prices/scored.json) |

### In-house vertex price discovery

[Source collection](../evidence/ring-price-discovery/suite.json) · [Replay results](../evidence/ring-price-discovery/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-price-discovery/two-required-vertex-prices` | `cs.routing.layered-shortest-paths` | Separate prices give 4 and 6. Discovered joint prices prove the optimum 10 by exact replay. A capped search reaches its independently checked ceiling 6 | [Counted](../evidence/ring-price-discovery/scored.json) |

### In-house ceiling for vertex-price bounds

[Source collection](../evidence/ring-price-ceiling/suite.json) · [Replay results](../evidence/ring-price-ceiling/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-price-ceiling/four-crossing-price-gap` | `cs.routing.layered-shortest-paths` | A checked relaxed mixture caps all admissible vertex-price bounds at zero. The complete frontier proves optimum 8 and infeasibility without the bypass | [Counted](../evidence/ring-price-ceiling/scored.json) |

### In-house routing via vertex-split trees

[Source collection](../evidence/ring-vertex-splits/policies.json) · [Replay results](../evidence/ring-vertex-splits/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-vertex-splits/four-crossing-price-gap` | `cs.routing.layered-shortest-paths` | A six-leaf tree proves the optimum 8. All 60 single vertex splits give a bound of at most 0 | Continuation of `ring-price-ceiling/four-crossing-price-gap` |
| `ring-vertex-splits/four-crossing-without-bypass` | `cs.routing.layered-shortest-paths` | All six leaves are infeasible, agreeing with the complete frontier on the cheap-track variant | Continuation of `ring-price-ceiling/four-crossing-price-gap` |
| `ring-vertex-splits/four-crossings-plus-toll-gate` | `cs.routing.layered-shortest-paths` | Seven leaves certify optimum 11 with zero joint states. The best of 126 single splits gives 3 | [Counted](../evidence/ring-vertex-splits/scored.json) |

### In-house layered routing across forced separators

[Source collection](../evidence/ring-segments/suite.json) · [Replay results](../evidence/ring-segments/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-segments/three-crossing-blocks` | `cs.routing.layered-shortest-paths` | Three segment trees certify optimum 22. Replay checks 984 reachability arcs and 567 route relaxations, compared with 2,981 route relaxations for the flat tree | [Counted](../evidence/ring-segments/scored.json) |
| `ring-segments/cycle-can-change-cut` | `cs.routing.layered-shortest-paths` | The complete frontier gives 25. The segment proposal rejects because label 0 can take either of two positions at the first cut | — |

### In-house layered routing through ambiguous interfaces

[Source collection](../evidence/ring-separator-tables/suite.json) · [Replay results](../evidence/ring-separator-tables/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `ring-separator-tables/cycle-can-change-cut` | `cs.routing.layered-shortest-paths` | Continues the uncounted forced-separator control. Discarding colliding tuples leaves one assignment per cut and proves 25 | — |
| `ring-separator-tables/two-ambiguous-routing-interfaces` | `cs.routing.layered-shortest-paths` | Separate slice minima give 0. A chain over four cut states gives 3 and agrees with the complete frontier | [Counted](../evidence/ring-separator-tables/scored.json) |
| `ring-separator-tables/signed-flip-control` | `cs.routing.layered-shortest-paths` | A negative middle switch changes the optimum to minus 4 and the checked witness uses the free early swap | Continuation of `ring-separator-tables/two-ambiguous-routing-interfaces` |

### In-house signed disjoint-route counts on DAGs

[Source collection](../evidence/disjoint-dag-cost-spectrum/suite.json) · [Replay results](../evidence/disjoint-dag-cost-spectrum/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `disjoint-dag-cost-spectrum/signed-double-collision-dag` | `cs.routing.disjoint-dag-cost-spectrum` | Six disjoint pairs have four distinct costs and one optimum at minus 2. First-collision totals match the exhaustive oracle | [Counted](../evidence/disjoint-dag-cost-spectrum/scored.json) |
| `disjoint-dag-cost-spectrum/stationary-route-dag` | `cs.routing.disjoint-dag-cost-spectrum` | A length-zero route occupies its terminal. The only disjoint pair costs 1 | [Counted](../evidence/disjoint-dag-cost-spectrum/scored.json) |
| `disjoint-dag-cost-spectrum/equal-cost-pairings` | `cs.routing.disjoint-dag-cost-spectrum` | The unrestricted determinant is zero and the prescribed pairing has one disjoint pair at cost 5 | — |

### In-house signed low-cost DAG replay

[Source collection](../evidence/disjoint-dag-cost-cap/suite.json) · [Replay results](../evidence/disjoint-dag-cost-cap/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `disjoint-dag-cost-cap/negative-exit-with-expensive-decoys` | `cs.routing.disjoint-dag-cost-spectrum` | A two-term capped check preserves the unique optimum minus 10. Full support needs 40 terms and an independent oracle checks 52 unrestricted pairs | [Counted](../evidence/disjoint-dag-cost-cap/scored.json) |

### In-house recovery of fixed-pair witnesses from exact counts

[Source collection](../evidence/disjoint-dag-witness/suite.json) · [Replay results](../evidence/disjoint-dag-witness/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `disjoint-dag-witness/two-tied-optima-with-decoys` | `cs.routing.disjoint-dag-cost-spectrum` | Two optimal disjoint pairs cost minus 5. Grouped deletion finds a checkable pair in 17 probes, compared with 58 for single-edge deletion | [Counted](../evidence/disjoint-dag-witness/scored.json) |

### In-house proof for exact signed graph and witness bytes

[Source collection](../evidence/disjoint-dag-kernel-input/suite.json) · [Replay results](../evidence/disjoint-dag-kernel-input/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `disjoint-dag-kernel-input/wide-integer-detour` | `cs.routing.disjoint-dag-cost-spectrum` | Lean and NanoDa certify optimum 3 for the canonical graph and witness bytes. One unit changes the exact optimum to 4 and the old proof is rejected | [Counted](../evidence/disjoint-dag-kernel-input/scored.json) |

### In-house rational automata equivalence and falsification

[Source collection](../evidence/weighted-automata-equivalence/suite.json) · [Replay results](../evidence/weighted-automata-equivalence/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-equivalence/hidden-rational-split` | `cs.automata.rational-weighted-equivalence` | A checked three-row invariant certifies equality for all words. The Python oracle checks 31 words and the basis is reused after changing the initial mixture | [Counted](../evidence/weighted-automata-equivalence/scored.json) |
| `weighted-automata-equivalence/two-letter-weight-mismatch` | `cs.automata.rational-weighted-equivalence` | Changing one transition row yields the checked counterexample ab with values 1/6 and 1/4 | Continuation of `weighted-automata-equivalence/hidden-rational-split` |

### In-house least-cost rational automata distinctions

[Source collection](../evidence/weighted-automata-minimum-cost/scored.json) · [Replay results](../evidence/weighted-automata-minimum-cost/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-minimum-cost/shortest-is-not-cheapest` | `cs.automata.rational-weighted-least-cost` | The first one-letter distinction costs 9. A two-letter word reaches the checked minimum cost 4 | [Counted](../evidence/weighted-automata-minimum-cost/scored.json) |
| `weighted-automata-minimum-cost/free-letter-loop` | `cs.automata.rational-weighted-least-cost` | A two-row invariant handles arbitrarily many free prefixes and certifies minimum cost 2 | [Counted](../evidence/weighted-automata-minimum-cost/scored.json) |
| `weighted-automata-minimum-cost/cancelling-cheap-words` | `cs.automata.rational-weighted-least-cost` | Exact walk contributions cancel on cheaper words. The checked minimum is 3 | [Counted](../evidence/weighted-automata-minimum-cost/scored.json) |

### In-house minimum-state rational realizations

[Source collection](../evidence/weighted-automata-minimization/suite.json) · [Replay results](../evidence/weighted-automata-minimization/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-minimization/hidden-cancelling-modes` | `cs.automata.rational-weighted-minimization` | A two-state realization of a five-state model matches an invertible order-two Hankel minor | [Counted](../evidence/weighted-automata-minimization/scored.json) |
| `weighted-automata-minimization/tiny-visible-mode` | `cs.automata.rational-weighted-minimization` | A rational change of 1/10^24 leaves a mode visible and raises the exact minimum to three | Continuation of `weighted-automata-minimization/hidden-cancelling-modes` |

### In-house nonnegative state constraints

[Source collection](../evidence/weighted-automata-nonnegative/suite.json) · [Replay results](../evidence/weighted-automata-nonnegative/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-nonnegative/four-phase-zero` | `cs.automata.nonnegative-rational-realization` | Reproduces Benvenuti and Farina's Example 7 with three signed and four nonnegative states | — |
| `weighted-automata-nonnegative/ten-phase-positive` | `cs.automata.nonnegative-rational-realization` | A full-support unary series requires ten nonnegative states and only six unrestricted states | [Counted](../evidence/weighted-automata-nonnegative/scored.json) |

### Nonnegative realization with trace-scaled Hankel blocks

[Source collection](../evidence/weighted-automata-trace/suite.json) · [Replay results](../evidence/weighted-automata-trace/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-trace/four-phase-weaker-separation` | `cs.automata.nonnegative-rational-realization` | A higher-leakage variant of the published four-phase model certifies four states at quotient 49/16 | — |
| `weighted-automata-trace/eight-phase-weaker-separation` | `cs.automata.nonnegative-rational-realization` | An eight-phase continuation closes at eight with quotient 2025/287 despite weaker crossed products | Continuation of `weighted-automata-nonnegative/ten-phase-positive` |

### In-house discovery of nonuniform trace weights

[Source collection](../evidence/weighted-automata-trace-discovery/suite.json) · [Replay results](../evidence/weighted-automata-trace-discovery/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-trace-discovery/misweighted-observables` | `cs.automata.nonnegative-rational-realization` | Exact row scaling certifies six nonnegative states after the best uniform bound among the full matchings gives five | [Counted](../evidence/weighted-automata-trace-discovery/scored.json) |
| `weighted-automata-trace-discovery/tiny-trace-margin` | `cs.automata.nonnegative-rational-realization` | The same scaling closes a 10^24 offset variant with a rational margin above five | Continuation of `weighted-automata-trace-discovery/misweighted-observables` |

### Concrete canonical rational automata proofs

[Source collection](../evidence/weighted-automata-wire/scored.json) · [Replay results](../evidence/weighted-automata-wire/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-wire/free-cancellation-canonical` | `cs.automata.rational-weighted-least-cost` | Two kernels check the exact canonical input and price-3 distinction. The independent affine invariant proves both models agree on every free word | [Counted](../evidence/weighted-automata-wire/scored.json) |
| `weighted-automata-wire/free-cancellation-edited` | `cs.automata.rational-weighted-least-cost` | A one-entry rational edit exposes a free distinguishing word and the original theorem fails comparison at the changed bytes | Continuation of `weighted-automata-wire/free-cancellation-canonical` |

### Shifted traces for nonnegative automata

[Source collection](../evidence/weighted-automata-shift/suite.json) · [Replay results](../evidence/weighted-automata-shift/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-shift/four-phase-large-leakage` | `cs.automata.nonnegative-rational-realization` | A negative trace closes the previous four-phase leakage interval at four states | — |
| `weighted-automata-shift/six-phase-large-leakage` | `cs.automata.nonnegative-rational-realization` | The original shifted trace gives [5, 6]. The bounded trace continuation later closes the gap at six. | — |
| `weighted-automata-shift/two-reflections-compose` | `cs.automata.nonnegative-rational-realization` | Two single-symbol traces are positive. The product has trace −1 and forces a fourth nonnegative state | [Counted](../evidence/weighted-automata-shift/scored.json) |

### In-house noncommutative word expressions

[Source collection](../evidence/weighted-automata-cauchy/suite.json) · [Replay results](../evidence/weighted-automata-cauchy/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-cauchy/weighted-distributivity-with-empty-factor` | `cs.automata.weighted-word-expressions` | A five-row span verifies the factored and expanded coefficients with a nonzero empty factor | [Counted](../evidence/weighted-automata-cauchy/scored.json) |
| `weighted-automata-cauchy/reversed-weighted-word` | `cs.automata.weighted-word-expressions` | Changing ab to ba leaves the commutative projection unchanged and gives exact outputs 2/21 and zero on ab | Continuation of `weighted-automata-cauchy/weighted-distributivity-with-empty-factor` |

### Proper repetition in weighted word expressions

[Source collection](../evidence/weighted-automata-star/suite.json) · [Replay results](../evidence/weighted-automata-star/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-star/weighted-star-denesting` | `cs.automata.weighted-word-expressions` | The known denesting identity holds with signed rational letter coefficients | — |
| `weighted-automata-star/cancelled-constant-star` | `cs.automata.weighted-word-expressions` | A zero empty coefficient established by cancellation admits repetition and a two-row span checks equality | [Counted](../evidence/weighted-automata-star/scored.json) |
| `weighted-automata-star/reversed-star-chunk` | `cs.automata.weighted-word-expressions` | The ordered word ab distinguishes the reversed repeated chunk with outputs −2/15 and zero | — |

### Wide rational automata with reconstructed spans

[Source collection](../evidence/weighted-automata-compact/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-compact/wide-conjugate-cycle` | `cs.automata.rational-weighted-equivalence` | Two 16-state models share the same series with a compact 16-row invariant; the dense certificate exceeds the byte cap | [Counted](../evidence/weighted-automata-compact/scored.json) |

### Bounded transition trace obstructions

[Source collection](../evidence/weighted-automata-bounded-trace/suite.json) · [Replay results](../evidence/weighted-automata-bounded-trace/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-bounded-trace/six-phase-bounded` | `cs.automata.nonnegative-rational-realization` | The bounded trace closes the existing six-phase interval [5, 6] at 6 | — |
| `weighted-automata-bounded-trace/decaying-six-phase-plus-tail` | `cs.automata.nonnegative-rational-realization` | A bounded nonperiodic series has signed rank five and requires seven nonnegative states | [Counted](../evidence/weighted-automata-bounded-trace/scored.json) |
| `weighted-automata-bounded-trace/amplifying-six-phase` | `cs.automata.nonnegative-rational-realization` | The stronger obstruction rejects as a transition row exceeds the verified unit bound | — |

### Formal rational reciprocals of ordered expressions

[Source collection](../evidence/weighted-automata-inverse/suite.json) · [Replay results](../evidence/weighted-automata-inverse/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-inverse/inverse-reverses-factor-order` | `cs.automata.weighted-word-expressions` | The known reciprocal law holds and a three-row invariant covers all words | — |
| `weighted-automata-inverse/incorrect-inverse-order` | `cs.automata.weighted-word-expressions` | Reversing the reciprocal composition changes the value on ab from zero to 1/36 | — |

### Full-width shortest weighted distinguishing word

[Source collection](../evidence/weighted-automata-horizon/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-horizon/dimension-tight-distinguishing-length` | `cs.automata.rational-weighted-least-cost` | Two 16-state machines agree on all shorter words and distinguish at length 31 | [Counted](../evidence/weighted-automata-horizon/scored.json) |

### Labeled DAG profile transfer

[Source collection](../evidence/weighted-automata-labeled-dag/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-labeled-dag/layered-network-path-profile` | `cs.graph.labeled-path-equivalence` | Different DAG layouts have equal path profiles, and reversing reduces the span from 14 to nine rows. Adding one edge yields a cheapest distinction at price ten | [Counted](../evidence/weighted-automata-labeled-dag/scored.json) |

### Wide tagged least-cost automata certificates

[Source collection](../evidence/weighted-automata-compact-cost/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-compact-cost/wide-conjugate-cost-horizon` | `cs.automata.rational-weighted-least-cost` | The prefix-linked certificate fits the packet limit and confirms least cost 31 for the signed conjugate model | Continuation of `weighted-automata-horizon/dimension-tight-distinguishing-length` |

### Calibrated growth in nonnegative realization

[Source collection](../evidence/weighted-automata-growth-trace/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-growth-trace/half-rate-six-phase-tail` | `cs.automata.nonnegative-rational-realization` | A weighted growth potential certifies one eighth for the shift and closes the previous lower interval at seven | Continuation of `weighted-automata-bounded-trace/decaying-six-phase-plus-tail` |

### Three-route compatibility with equal pair spectra

[Source collection](../evidence/three-pair-marginals/suite.json) · [Replay results](../evidence/three-pair-marginals/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-pair-marginals/consistent-three-pair-spectra` | `cs.routing.three-pair-summary-compatibility` | Two disjoint triples at signed cost two despite pair summaries shared with an infeasible graph | [Counted](../evidence/three-pair-marginals/scored.json) |
| `three-pair-marginals/inconsistent-three-pair-spectra` | `cs.routing.three-pair-summary-compatibility` | Pair summaries remain the same while an incompatible parity cycle leaves no disjoint triple | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Signed cutoff replay for three fixed routes

[Source collection](../evidence/three-route-cutoff/suite.json) · [Replay results](../evidence/three-route-cutoff/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-cutoff/simultaneous-collision` | `cs.routing.three-route-signed-spectrum` | Four feasible triples with optimum three. The one simultaneous three-way collision has cost minus two and its exact mask rejects relabeling | [Counted](../evidence/three-route-cutoff/scored.json) |
| `three-route-cutoff/negative-exit-then-single-feasible-triple` | `cs.routing.three-route-signed-spectrum` | Extending the signed negative-exit construction to three routes preserves the optimum of minus eight under a two-term cap | Continuation of `disjoint-dag-cost-cap/negative-exit-with-expensive-decoys` |
| `three-route-cutoff/wrong-mask-at-a-shared-junction` | `cs.routing.three-route-signed-spectrum` | The original graph excludes triples through minus three, and a certificate from the graph with unrestricted ownership rejects | — |

### Signed lane diamonds with suffix potentials

[Source collection](../evidence/three-route-suffix-potentials/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-suffix-potentials/three-lanes-signed-diamonds` | `cs.routing.three-route-signed-spectrum` | A three-lane, 67-vertex graph has 32,768 optimal triples at minus eight. Suffix potentials replay the same cutoff certificate in four terms | [Counted](../evidence/three-route-suffix-potentials/scored.json) |

### Optimal three-route witnesses through monotone cuts

[Source collection](../evidence/three-route-cut-witness/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-cut-witness/signed-correlated-gate` | `cs.routing.three-route-signed-spectrum` | Two correlated gate assignments give 8,192 optima at minus eight. Cut-based extraction recovers one checked triple in 43 probes | [Counted](../evidence/three-route-cut-witness/scored.json) |

### Concrete masked DAG and multiple vertex prices

[Source collection](../evidence/three-route-kernel-bound/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-kernel-bound/two-priced-signed-gates` | `cs.routing.three-route-signed-spectrum` | Two gate prices close the optimum at minus ten in both kernels. A changed arc moves the optimum to minus eleven and rejects the original proof | [Counted](../evidence/three-route-kernel-bound/scored.json) |

### Discovered three-route prices and a finite price ceiling

[Source collection](../evidence/three-route-price-discovery/scored.json) · [Replay results](../evidence/three-route-price-discovery/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-price-discovery/parity-gates-with-signed-fallbacks` | `cs.routing.three-route-signed-spectrum` | Two relaxed route families cap every vertex-price bound at minus one although the signed optimum is zero. Three other cases close with solver proposals | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Typed optimum through a complete monotone cut

[Source collection](../evidence/three-route-cut-optimum/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-cut-optimum/source-arc-split-on-parity-fallback` | `cs.routing.three-route-signed-spectrum` | Three crossing branches with bounds three, three, and zero yield an optimum of zero in both kernels | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |
| `three-route-cut-optimum/two-origins-beyond-a-signed-prefix` | `cs.routing.three-route-signed-spectrum` | Both early branches retain a price ceiling of minus one. A later six-arc cut closes the optimum at zero in both kernels | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Guided search reaches a complete cut within the budget

[Source collection](../evidence/three-route-cut-discovery/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-cut-discovery/delayed-parity-fork-with-relaxed-witness-guidance` | `cs.routing.three-route-signed-spectrum` | A checked mixture avoids 12 cuts and helps reach a dual-kernel optimum at the same four solver queries that leave the unguided search open | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Complete two-cut proof beyond every single-cut price bound

[Source collection](../evidence/three-route-serial-cuts/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-serial-cuts/serial-parity-blocks` | `cs.routing.three-route-signed-spectrum` | Exact mixtures obstruct all 21 single cuts. A typed nine-leaf tree reuses the original prices and proves the optimum at zero | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Compose block optima and spectra across signed mandatory bridges

[Source collection](../evidence/three-route-series/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-series/four-parity-blocks-with-signed-bridges` | `cs.routing.three-route-signed-spectrum` | A single cached block spectrum and three verified separators close the 48-vertex optimum at minus six in both kernels | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |
| `three-route-series/four-distinct-parity-blocks-with-wide-signed-shifts` | `cs.routing.three-route-signed-spectrum` | Four distinct blocks reproduce the flat spectrum in 3,827 updates and prove optimum 624 with twelve local bounds | Continuation of `three-pair-marginals/consistent-three-pair-spectra` |

### Transfer automata checks to physical-capacity signed routing

[Source collection](../evidence/three-route-language/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language/three-distinct-automaton-states-at-one-physical-gate` | `cs.routing.regular-language-physical-capacity` | Physical occupancy restores optimum six where state-copy occupancy reports minus twelve. Both kernels check the shared price bound | [Counted](../evidence/three-route-language/scored.json) |
| `three-route-language/wide-language-frontier-with-signed-private-prefixes` | `cs.routing.regular-language-physical-capacity` | The 71-vertex continuation counts 1,048,576 feasible triples using a small exact frontier and replays the optimum in both kernels | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |

### Checked physical prices tighten a language-constrained cutoff

[Source collection](../evidence/three-route-language-priced-cutoff/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-priced-cutoff/different-savings-at-a-shared-priced-gate` | `cs.routing.regular-language-physical-capacity` | A reused physical price trims a 71-vertex disjoint cutoff from 2,214 to 434 coefficient updates and proves optimum minus two in both kernels | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |

### Spectral trace-deficit proof and larger exact positive-realization holdouts

[Source collection](../evidence/weighted-automata-spectral-chain/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `weighted-automata-spectral-chain/eight-phase-antiperiodic-spike` | `cs.automata.nonnegative-rational-realization` | The exact bounded trace with signed rank five and trace minus three closes the nonnegative state count at eight | Continuation of `weighted-automata-bounded-trace/decaying-six-phase-plus-tail` |
| `weighted-automata-spectral-chain/fourteen-phase-two-letter-antiperiodic-spike` | `cs.automata.nonnegative-rational-realization` | The four-letter shift has signed rank eight and trace minus six, closing the nonnegative state count at fourteen | Continuation of `weighted-automata-bounded-trace/decaying-six-phase-plus-tail` |
| `weighted-automata-spectral-chain/amplified-two-letter-antiperiodic-spike` | `cs.automata.nonnegative-rational-realization` | The unit bound refuses an amplifying upper realization with signed trace minus forty-eight | — |

### Cyclic language state across signed mandatory bridges

[Source collection](../evidence/three-route-language-series/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-series/four-parity-blocks-with-mod-three-fallback-language` | `cs.routing.regular-language-physical-capacity` | The cheapest local triple in every block rejects the language. State-aware transfer gives optimum five in 696 coefficient updates | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |
| `three-route-language-series/one-mandatory-bridge-changes-the-language-state` | `cs.routing.regular-language-physical-capacity` | One bridge symbol changes the admissible fallback residue and the checked optimum to four | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |
| `three-route-language-series/seven-parity-blocks-with-mod-three-fallback-language` | `cs.routing.regular-language-physical-capacity` | The 84-vertex holdout replays 13,440 optima at minus one with 4,605 block and transfer updates | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |

### Residue-conditioned suffix proof for signed language routes

[Source collection](../evidence/three-route-language-residue-bound/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-residue-bound/eight-distinct-parity-blocks-with-a-modular-language` | `cs.routing.regular-language-physical-capacity` | The checked finite table closes optimum one and reduces 1,463 cutoff products to 70 after 1,162 state trials | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |
| `three-route-language-residue-bound/heterogeneous-residue-table-with-edited-bridge` | `cs.routing.regular-language-physical-capacity` | Eight fallbacks are accepted after the bridge edit and refute the frozen prediction of zero with a verified optimum of minus fourteen | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |

### Kernel proof binds signed separator tables to the complete graph

[Source collection](../evidence/three-route-language-graph-proof/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-graph-proof/four-block-graph-optimum` | `cs.routing.regular-language-physical-capacity` | The complete canonical 48-vertex graph and route witness replay at optimum five in both kernels | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |
| `three-route-language-graph-proof/eight-block-graph-optimum` | `cs.routing.regular-language-physical-capacity` | The 96-vertex optimum of one is checked from the actual graph using 216 local route products and signed Bellman rows | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |
| `three-route-language-graph-proof/eight-block-graph-optimum-after-a-bridge-edit` | `cs.routing.regular-language-physical-capacity` | Both kernels prove the edited optimum of minus fourteen. The original proof is refused against the changed trusted statement | Continuation of `three-route-language/three-distinct-automaton-states-at-one-physical-gate` |

### Ordered DFA composition separates equal bridge-label multisets

[Source collection](../evidence/three-route-language-ordered/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-ordered/reset-then-increment` | `cs.routing.regular-language-physical-capacity` | The ordered verifier and both kernels close the 48-vertex optimum at minus six. Swapping the same labels changes the optimum to minus three | [Counted](../evidence/three-route-language-ordered/scored.json) |
| `three-route-language-ordered/increment-then-reset` | `cs.routing.regular-language-physical-capacity` | Resetting on the last bridge rejects the original witness and leaves sixteen optima at minus three | Continuation of `three-route-language-ordered/reset-then-increment` |
| `three-route-language-ordered/wide-reset-then-increment` | `cs.routing.regular-language-physical-capacity` | In the heterogeneous 96-vertex case, exact and kernel replay close 256 optima at minus fourteen | Continuation of `three-route-language-ordered/reset-then-increment` |
| `three-route-language-ordered/wide-increment-then-reset` | `cs.routing.regular-language-physical-capacity` | The reversed 96-vertex case costs minus eight, with identical ordered and direct certificates | Continuation of `three-route-language-ordered/reset-then-increment` |

### Shared signed spectrum under one changing fee per block

[Source collection](../evidence/three-route-language-price-profile/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-price-profile/ten-block-marked-fare-base` | `cs.routing.regular-language-physical-capacity` | A single block profile handles ten distinct exact integer fees. Both kernels prove the 120-vertex optimum of minus one hundred and exact replay counts 1,024 optima | [Counted](../evidence/three-route-language-price-profile/scored.json) |
| `three-route-language-price-profile/ten-block-marked-fare-after-reset` | `cs.routing.regular-language-physical-capacity` | A last-bridge reset changes the optimum to minus ninety-four. The shared profile cuts local coefficient updates from 970 to 97 with identical certificates | Continuation of `three-route-language-price-profile/ten-block-marked-fare-base` |

### Distinct physical endpoints across several crossing choices

[Source collection](../evidence/three-route-language-multiple-crossings/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-multiple-crossings/four-block-shared-alternative-gate` | `cs.routing.regular-language-physical-capacity` | Three feasible crossing tuples per cut give optimum minus five and 48 optima. A minus-seven claim double-books a physical gate | [Counted](../evidence/three-route-language-multiple-crossings/scored.json) |
| `three-route-language-multiple-crossings/nine-block-shared-alternative-gate` | `cs.routing.regular-language-physical-capacity` | Four cached blocks and a sparse boundary state table match the 117-vertex direct certificate with 14,336 optima at minus fourteen | Continuation of `three-route-language-multiple-crossings/four-block-shared-alternative-gate` |

### Canonical multi-port optima with successor-complete sparse bounds

[Source collection](../evidence/three-route-language-sparse-crossings/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-sparse-crossings/four-block-shared-alternative-gate` | `cs.routing.regular-language-physical-capacity` | Both kernels check the full optimum of minus five. Removing a reachable successor fails before a receipt is written | Continuation of `three-route-language-multiple-crossings/four-block-shared-alternative-gate` |
| `three-route-language-sparse-crossings/nine-block-shared-alternative-gate` | `cs.routing.regular-language-physical-capacity` | Both kernels check the 117-vertex canonical optimum of minus fourteen with at most nine reachable states per layer | Continuation of `three-route-language-multiple-crossings/four-block-shared-alternative-gate` |

### Two independently changing tariffs in a signed block spectrum

[Source collection](../evidence/three-route-language-multiple-prices/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-multiple-prices/two-changing-fees-reset-then-increment` | `cs.routing.regular-language-physical-capacity` | One profile replaces ten block replays for independent fees. Both kernels prove the 120-vertex optimum of minus 9,007,199,254,741,037 | [Counted](../evidence/three-route-language-multiple-prices/scored.json) |
| `three-route-language-multiple-prices/two-changing-fees-increment-then-reset` | `cs.routing.regular-language-physical-capacity` | The bridge reorder changes the optimum to minus 9,007,199,254,741,034 and exact replay preserves 1,024 optima | Continuation of `three-route-language-multiple-prices/two-changing-fees-reset-then-increment` |

### Future physical destinations survive cuts through skipped blocks

[Source collection](../evidence/three-route-language-carried-ports/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-carried-ports/five-block-carried-gate` | `cs.routing.regular-language-physical-capacity` | A skipped block changes the 65-vertex optimum to minus twenty-two. Both kernels check the full graph and an omitted carried destination fails export | [Counted](../evidence/three-route-language-carried-ports/scored.json) |
| `three-route-language-carried-ports/nine-block-carried-gate` | `cs.routing.regular-language-physical-capacity` | The 117-vertex graph closes at minus thirty-one with 512 optima. A minus-thirty-two witness reuses the future shared gate | Continuation of `three-route-language-carried-ports/five-block-carried-gate` |

### Kernel counts of tight histories and physical upper bounds

[Source collection](../evidence/three-route-language-tight-counts/scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `three-route-language-tight-counts/five-block-carried-gate` | `cs.routing.regular-language-physical-capacity` | Both kernels check 64 tight histories and at most 64 distinct physical triples at minus twenty-two. Decrementing a positive successor count fails export | Continuation of `three-route-language-carried-ports/five-block-carried-gate` |
| `three-route-language-tight-counts/nine-block-carried-gate` | `cs.routing.regular-language-physical-capacity` | Both kernels check at most 512 physical triples at the optimum on 117 vertices. Exact search gives the matching count and the formal lower count remains open | Continuation of `three-route-language-carried-ports/five-block-carried-gate` |

### Flow continuation claims

[Source collection](../evidence/capacitated-routing/lineage.json) · [Replay results](../evidence/capacitated-routing/resume-scored.json)

| Problem key | Type | Recorded outcome | Tally |
| --- | --- | --- | --- |
| `flow-lineage/canal-capacity-1` | `cs.routing.capacitated-flow` | Original optimum replayed | Continuation of `capacitated-routing/canal` |
| `flow-lineage/canal-capacity-2` | `cs.routing.capacitated-flow` | Changed optimum replayed with the original potentials | Continuation of `capacitated-routing/canal` |
| `flow-lineage/canal-capacity-3-inherited-bound` | `cs.routing.capacitated-flow` | Inherited lower bound was valid and loose | Continuation of `capacitated-routing/canal` |
| `flow-lineage/canal-capacity-3` | `cs.routing.capacitated-flow` | Fresh agent reused the flow and replayed a new certificate | Continuation of `capacitated-routing/canal` |
| `flow-lineage/depot-fixed-pair-gap` | `cs.routing.fixed-pairs` | Fixed and interchangeable minima differ in the checked instance | Continuation of `capacitated-routing/depot` |
