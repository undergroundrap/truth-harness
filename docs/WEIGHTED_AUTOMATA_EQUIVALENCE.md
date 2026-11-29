# Exact equivalence of rational weighted automata

The checker compares two finite automata that assign a rational value to every word. For each machine, the value of `a1 ... ak` is its initial row multiplied by the transition matrices in word order and then by the final column. The empty word uses the initial row and final column directly.

```text
node tools/weighted-automata-equivalence.mjs find query.json
node tools/weighted-automata-equivalence.mjs check query.json certificate.json
```

A `truth-harness.weighted-automata-equivalence.v0` query supplies one ordered `alphabet` and `left` and `right` models. Each model has `initial`, `transitions`, and `final`. One square transition matrix corresponds to each symbol in alphabet order. Values are signed integer or fraction strings with a positive denominator. The verifier accepts up to 16 states per model and eight symbols. Inputs and replayable certificates are capped at 64 KiB. Exact arithmetic also has operation and digit budgets.

## Certificates

The tool combines the two state spaces by a block-diagonal transition matrix and negates the second initial row. Reading the final column in the combined model gives the difference of the two word values.

A `span` certificate supplies rows `B`, coordinates `c` for the initial row, and a coordinate matrix `C(a)` for each symbol. Replay checks that `c B` is the combined initial row, `B M(a) = C(a) B` for each symbol, and every row of `B` has zero output difference. The initial row belongs to an invariant subspace, so every word has zero difference. The packet fields are `basis`, `initial_coordinates`, and `transition_coordinates`.

A `word` certificate gives the symbols of a claimed counterexample. Replay computes the two exact word values and accepts only a difference. Both certificate variants use schema version `truth-harness.weighted-automata-equivalence-certificate.v0` and bind the original query bytes with `query_sha256`. Save the `certificate` field from `find` and supply it to `check` for independent replay.

The producer builds a reachable basis by exact row elimination and queues symbol extensions only from newly independent rows. It sends any candidate certificate through the replay checker. The bounded checker recognizes malformed input, rejected evidence, and exhausted resources separately. Exit codes are 0 for acceptance, 1 for rejection, 2 for malformed input, and 3 for a limited run.

The method follows established weighted-automata equivalence algorithms. Lean and NanoDa verify the signed block reduction, exact rational row composition, and all-word invariant theorem. Executable replay checks a supplied matrix certificate or counterexample on the serialized query. A concrete input-to-kernel binding for these matrices remains open. [Tzeng's equivalence algorithm](https://epubs.siam.org/doi/abs/10.1137/0221017) · [Kiefer's proofs, Section 2](https://arxiv.org/pdf/2009.01217) · [Frozen trials and proof replay](../evidence/weighted-automata-equivalence/README.md)

## Minimum-cost distinction

An optional `letter_costs` array adds one nonnegative integer string per alphabet symbol. A `cost-word` certificate gives a distinguishing `word`, its total `cost` C, and a tagged span. Each row has a natural cost tag below C. The initial coordinates may use only zero-tag rows. For a row tagged d and symbol a, the certificate supplies closure coordinates when d plus the letter cost is below C. The coordinates may use only rows with tags at most that sum. The corresponding entry is `null` when the sum reaches or exceeds C. Every basis row has zero output difference. For C = 0 the lower certificate has no rows.

Starting at cost zero, multiplying by a symbol preserves a representation using only tags at or below the prefix cost. The nonnegative costs keep every prefix of a word of cost below C inside the checked range. The lower certificate therefore covers all cheaper words, including arbitrarily long words that use free transitions. Exact evaluation of the witness supplies the upper bound. A plain `word` certificate still establishes inequality and carries no minimum-cost claim.

Discovery processes queued vector words in increasing cost and extends only independent rows. A discarded row is a combination of rows already reached at no greater cost. Its extensions are therefore covered at no greater cost. At most one queued extension per symbol is created for each independent row. Equivalent models can still use the ordinary all-word span certificate. Lean and NanoDa check the minimum-cost implication for a supplied typed certificate. The executable checker validates the serialized matrices and coordinates independently.

Letter costs here are fixed external prices on symbols. Kiefer et al. study weighted automata whose costs depend on each run and discuss equivalence and isolation-based counterexample generation. The proof here applies to the external nonnegative letter-cost model. [Kiefer et al., Sections 3 and 4](https://people.mpi-sws.org/~joel/publications/equivprobaut12.pdf) · [Independent replay and controls](../evidence/weighted-automata-minimum-cost/README.md)

## Minimum-state realizations

```text
node tools/weighted-automata-equivalence.mjs minimize model.json
node tools/weighted-automata-equivalence.mjs check-minimum model.json certificate.json
```

A `truth-harness.weighted-automata-minimization.v0` query supplies an ordered `alphabet` and one `model` in the matrix format above. Save the `certificate` field from `minimize` to pass to `check-minimum`.

For prefixes P and suffixes S, the Hankel entry H(p,s) is the original value on the concatenated word ps. Any equivalent machine with n states factors this matrix through its n-state space. The row for a prefix is its reachable row. The column for a suffix is the output obtained by starting in each state and reading that suffix. A square submatrix with a checked right inverse therefore certifies a lower bound equal to its order. A smaller model and an ordinary all-word span certificate give the upper bound.

Discovery constructs forward and backward bases by exact elimination, selects independent rows and columns of their product, and expresses the new model in coordinates on that minor. Replay recomputes the minor entries and verifies their product with the supplied `inverse` equals the identity. It then checks the supplied `equivalence` span against the original model and the candidate `minimized` model. The Hankel word arrays are `prefixes` and `suffixes`. The zero series uses the smallest permitted model size of one, with an empty lower witness.

Carlyle and Paz established the finite-rank realization characterization. The current tool checks signed rational realizations within the stated size budgets, with exact instance replay and a dual-kernel rank implication. Minimum size under nonnegative weight constraints is a separate problem. [Carlyle and Paz](https://doi.org/10.1016/S0022-0000(71)80005-3) · [Kiefer, Sections 3–4](https://arxiv.org/pdf/2009.01217) · [Frozen minimization replay](../evidence/weighted-automata-minimization/README.md)

## Nonnegative state bounds

The positive realization problem restricts every initial, transition, and final weight of an equivalent model to be nonnegative. The same `check-minimum` command also accepts `truth-harness.weighted-automata-nonnegative-bound-certificate.v0` packets. These carry `minimized` and its all-word `equivalence` span, together with equally long `prefixes` and `suffixes`. They use the existing minimization query. The input model can have signed weights.

For k matched prefix/suffix pairs, form the k by k Hankel block H. Require each H(i,i) to be positive and both crossed entries to be nonnegative. For distinct i and j require
`(k-1)^2 H(i,j) H(j,i) < H(i,i) H(j,j)`.
Any nonnegative model with at most k−1 states factors H through those states. For each diagonal, one state contributes at least the diagonal divided by k−1. If two diagonals chose the same state, multiplying their contributions would force the reverse inequality on the crossed entries. The chosen states must therefore all be distinct. This lower bound includes ordinary fooling sets and applies to some blocks with entirely positive entries.

Replay checks every upper-model weight and proves equivalence through the existing span. Equal bounds certify the nonnegative minimum. A strict interval preserves a verified upper model and a separate lower bound. Cases with weaker separation can need a different lower-bound argument, and synthesis of a small nonnegative model remains open in this tool. [Benvenuti and Farina on positive realization](https://doi.org/10.1016/S0167-6911(98)00098-X) · [Braun, Jain, Lee and Pokutta, Section 6 on related quantitative bounds](https://eccc.weizmann.ac.il/report/2013/056/revision/4/download/) · [Frozen comparisons](../evidence/weighted-automata-nonnegative/README.md)

### Trace lower bounds

A nonnegative certificate may supply `trace_weights`, one nonnegative rational per matched pair with positive total mass. Given the original Hankel block H and weights w, scale row i by w(i) divided by H(i,i). For the scaled square matrix M, compute T as the sum of its diagonal and S as the sum of M(i,j) M(j,i) over every ordered pair. The state lower bound is the ceiling of T squared divided by S.

A nonnegative model with n states factors M as U V, where U includes the row scaling. The reversed factor product V U has size n and nonnegative entries. It has the same trace and trace of the square as M. The trace of its square includes all squared diagonal entries, whose sum is at least T squared divided by n. The resulting inequality also holds when some supplied weights are zero. The upper proof still checks equivalence and every weight of the proposed nonnegative realization.

The matrix inequality is the trace bound of Gillis and Glineur applied to a scaled Hankel block. Independent replay records the chosen weights, exact quotient, and bounds. It certifies an exact minimum only when those bounds meet. [Gillis and Glineur](https://doi.org/10.1016/j.laa.2012.06.038) · [Frozen trace comparisons](../evidence/weighted-automata-trace/README.md)

### Propose trace weights

```text
node tools/weighted-automata-equivalence.mjs minimize model.json nonnegative-certificate.json
node tools/weighted-automata-equivalence.mjs check-minimum model.json improved-certificate.json
```

With a nonnegative certificate as its second argument, `minimize` first replays uniform trace weights on the chosen words. For the normalized crossed-product matrix Q, it uses exact elimination to solve Qw = 1. A nonnegative solution proposes weights for the same block. The command returns the candidate only when standalone replay verifies a stronger quotient than uniform. Singular systems, negative solutions, and exhausted arithmetic retain the checked uniform result. The output identifies which weights it selected and why. Save the returned `certificate` to replay independently. [Two-stage example and controls](../evidence/weighted-automata-trace-discovery/README.md)

## Prove a canonical cost query

The preparation tool accepts canonical cost queries and their replayed `cost-word` certificates. It renders a trusted statement and a candidate proof. The statement requires the independent Lean encoder to reproduce both exact input strings and proves the witness values and minimum cost. It binds the query and certificate contents directly, with the digest retained as a certificate field.

Use the ordered query fields `schema_version`, `alphabet`, `left`, `right`, and `letter_costs`. Each model lists `initial`, `transitions`, and `final` in that order. Weights use reduced rational strings, with denominator one omitted. Both files are compact JSON ending with one LF. The cost certificate uses the field order printed by `find`.

```text
node tools/weighted-automata-kernel-input.mjs canonical-query.json canonical-certificate.json
```

A `prepared` result supplies `challenge_source` and `solution_source` plus their digests. Write those strings exactly, run the Lean proof admission command, and replay the resulting packet. The concrete route supports the canonical cost format and the pinned proof budgets. Other serialization formats and concrete all-word span and state-minimality bindings remain separate proof targets. [Sample bytes, proof sources, and replay](../evidence/weighted-automata-wire/README.md)

### Shifted transition trace

A nonnegative packet can instead carry `transition_trace` with a nonempty `word` and an `inverse` for the ordinary selected Hankel minor H. Replay verifies the inverse, evaluates the shifted matrix H(w), and computes the trace of H(w) times the inverse. A negative value rules out any nonnegative realization of that minor's order r. The ordinary rank lower bound rules out smaller models, giving lower bound r + 1.

At dimension r the factorizations are H = P Q and H(w) = P A(w) Q. The square matrices form an invertible product. Cyclicity of trace then identifies the checked number with the trace of A(w). Each factor of A(w) is nonnegative in an admissible model, so its diagonal entries have nonnegative sum. Contexts with extra states can retain an interval. The periodic controls are related to published spectral obstructions for positive realizations. [Benvenuti and Farina, Section VI](https://sites.math.rutgers.edu/~sussmann/papers/res-farina-tutorial-positive-realization.pdf#page=9) · [Shifted trace experiments](../evidence/weighted-automata-shift/README.md)

## Verify weighted word expressions

```text
node tools/weighted-word-expression.mjs find expression-query.json
node tools/weighted-word-expression.mjs check expression-query.json certificate.json
```

A `truth-harness.weighted-word-expression.v0` query supplies `alphabet`, `left`, and `right`. Expression nodes use `op`. A `scalar` with `value` gives a coefficient on the empty word. A `letter` with `symbol` and `weight` gives a coefficient on one letter. An `add` supplies `terms`, and a `concat` supplies ordered `factors`. Weights are signed rational strings, and optional `letter_costs` use the matrix query's nonnegative integer format.

The concatenation coefficient at w sums the product of the two factor coefficients over every ordered split w = uv. Compiling the two factors creates a cross block that feeds the left output into the right initial row whenever a prefix ends. The initial cross contribution includes the empty split. The executable checker binds the expression input bytes, recompiles the matrices, then replays the underlying exact equivalence, counterexample, or minimum-cost certificate. Lean and NanoDa verify the sum and Cauchy product operations on typed matrices. [Schützenberger's automata construction](https://doi.org/10.1016/S0019-9958(61)80020-X) · [Frozen expression replays](../evidence/weighted-automata-cauchy/README.md)

## Repeat proper word expressions

The AST operation `{"op":"star","body":...}` sums every finite concatenation of nonempty pieces. It is available when exact evaluation gives a zero empty coefficient. The matrix update adds feedback from final states to the starting row. An isolated state supplies the empty word.

[Offline examples, assumptions, and controls](../evidence/weighted-automata-star/README.md) · [Accepted operator theorem](../evidence/weighted-automata-star/kernel-star-receipt.json)

To replay `rational_automata_proper_star` through both kernels, append the [proper-star proof fragments](../evidence/weighted-automata-star/) to the [Cauchy fragments](../evidence/weighted-automata-cauchy/) and the base [automata proof lane](examples/lean-weighted-automata-equivalence/) in base, Cauchy, star order. Use the assembled challenge and solution with the [proof runner](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof). The regression script `tools/lean-export-proof.test.ps1` shows the exact assembly.

## Bind expression proofs to canonical input

Prepare a checked equivalence span for a canonical, unpriced binary expression query. The typed compiler accepts scalars, letters, binary addition and concatenation, and proper star. The statement fixes the exact compact query with an LF terminator. Lean confirms that its independently typed syntax serializes to those bytes.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node tools/weighted-automata-kernel-input.mjs --expression evidence/weighted-automata-compiler/query.json evidence/weighted-automata-compiler/certificate.json
```

Preparation supplies the generated source and its digest. Use the [offline proof runner](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) for kernel acceptance. The statement binds the canonical query bytes and proves equality for every word. The span is checked through typed rational equations. The receipt records the accepted source digest. The raw certificate bytes are covered by exact checker replay. [Frozen example, assumptions and commands](../evidence/weighted-automata-compiler/README.md)

## Reconstruct wide spans from prefix links

When a dense certificate exceeds the packet limit, the producer can emit a `reachable-span`. Each basis row is either the initial signed row or a prior row extended by a single letter. The exact checker reconstructs every row and checks the same closure equations and zero outputs used by dense spans. [16-row input, independent conjugacy oracle and rejected controls](../evidence/weighted-automata-compact/README.md)

## Bound the extra states from bounded output

The optional `transition_trace.bounded: true` mode demands a full-rank signed input and checks the nonnegative upper model’s row sums. Uniform output boundedness limits the eigenvalues of a trimmed equivalent candidate’s shift matrix. A negative signed trace then supplies a lower bound of signed rank plus the ceiling of its absolute value. [Exact replay, proof argument, controls and scope](../evidence/weighted-automata-bounded-trace/README.md)

The sandwich theorem `rational_nonnegative_matrix_entry_sandwich` replays by assembling the base [automata proof sources](examples/lean-weighted-automata-equivalence/) followed by the [minimization](../evidence/weighted-automata-minimization/), [nonnegative](../evidence/weighted-automata-nonnegative/), and [bounded trace](../evidence/weighted-automata-bounded-trace/) fragments. The [proof lane](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and the regression script give exact commands.

For the onto observation projection, assemble base, minimization, nonnegative, scaled trace, shifted trace, and the bounded-trace `ProjectionChallenge.lean.inc` and `ProjectionSolution.lean.inc` fragments. The accepted theorem is `rational_reachable_observation_projection`.

## Check reciprocals of word expressions

The exact compiler accepts `{"op":"inverse","body":...}` if its operand’s empty coefficient is nonzero. It reduces the reciprocal to a proper star and reuses the compiled span checker. [Order-sensitive controls](../evidence/weighted-automata-inverse/README.md)

To replay `rational_automata_right_inverse`, assemble the base [automata sources](examples/lean-weighted-automata-equivalence/) followed by the Cauchy, proper-star, compiler and [reciprocal](../evidence/weighted-automata-inverse/) fragments in that order. The [proof runner](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and test script give the exact assembly.

Append the `LeftChallenge.lean.inc` and `LeftSolution.lean.inc` fragments to replay `rational_automata_left_inverse` using the same source chain.

## Check when a distinguishing word must exist

For weighted automata of combined dimension `n`, disagreement implies a word of length below `n`. The same limit applies to the shortest cheapest word under nonnegative integer symbol prices, including zero. The [frozen 32-state example](../evidence/weighted-automata-horizon/README.md) first differs at length 31 and verifies minimal cost by a 31-row span.

To replay `rational_shortest_nonzero_word_bound` or `rational_lex_cheapest_nonzero_word_bound`, assemble the base [automata files](examples/lean-weighted-automata-equivalence/) and the [minimization](../evidence/weighted-automata-minimization/) and [horizon](../evidence/weighted-automata-horizon/) fragments in that order. The [proof runner](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and regression script give the exact steps.

## Reuse weighted automata on labeled graph paths

Construct one adjacency matrix per label, summing parallel-edge weights at each ordered vertex pair. Initial and final unit vectors select the path endpoints. The automata span checker can compare the full path profiles and verify cheapest distinctions. Reversing both graphs exchanges prefix and suffix work and can reduce certificate size. [Frozen graph transfer and holdout](../evidence/weighted-automata-labeled-dag/README.md)

For the typed arguments, assemble the base [automata sources](examples/lean-weighted-automata-equivalence/) with the [minimization](../evidence/weighted-automata-minimization/) fragments followed by the path or reversal fragments. The [proof runner](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and full regression script show the exact invocation.

## Reconstruct tagged spans for wide least-cost witnesses

The `reachable-cost-word` certificate carries the concrete witness, tags, closure coordinates and prefix links needed to reconstruct the lower-bound span. The earlier cost-tagged proof rule applies once the rows are reconstructed. The producer selects the prefix-linked form when dense rows exceed 64 KiB. The canonical cost bridge accepts the dense form. [Wide test, exact replay and negative controls](../evidence/weighted-automata-compact-cost/README.md)

## Calibrate shifted traces with a weighted growth bound

Set `transition_trace.growth` to a positive rational `rate` and a strictly positive `potential` vector over the upper witness’s states. Each transition matrix must map the potential to a rowwise value at most the rate times the potential. This scales the per-state correction of a length-`k` shift to `rate^k`. Check one of the `bounded` and `growth` modes. [Frozen calibrated case and controls](../evidence/weighted-automata-growth-trace/README.md)

For `rational_weighted_growth_output_bound`, append the growth fragments to the base automata, minimization, and nonnegative proof files. For `rational_growth_bounds_useful_transition`, use base, minimization, nonnegative, scaled trace, shifted trace, bounded trace, weighted growth, then the `Useful` fragments. The regression script gives the exact source assembly. [Proof lane commands](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof)
