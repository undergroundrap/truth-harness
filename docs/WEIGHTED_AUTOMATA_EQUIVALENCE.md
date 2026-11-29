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
