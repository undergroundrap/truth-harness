# Sorting-network certificates and the 14-wire search

On November 29, 2026, Truth Harness froze comparator lists, expected outcomes, and negative controls before replay. All wires are zero-based, and a comparator sends the smaller value to the lower wire. The [catalog](../../packages/benchmarks/catalog/sorting-network-catalog.json) links each claim to its source and frozen input. The two independent executable checks agreed on the published constructions and on the broken network, which maps `[1,1,0]` to `[1,0,1]`. [Frozen inputs](frozen.json) · [Exact replay](scored.json)

| Claim | Scope checked offline |
| --- | --- |
| Published 9-wire construction | 25 comparators sort all 512 binary words. |
| Published 10-wire construction | 29 comparators sort all 1,024 binary words. |
| Published 14-wire construction | 51 comparators sort all 16,384 binary words. |
| 9-wire lower-bound subcase | With the first 23 comparators of the frozen construction fixed, no tail of zero or one comparators sorts. Lean and NanoDa. |
| 10-wire transfer | With the first 27 comparators fixed, no tail of zero or one comparators sorts. Lean and NanoDa. |
| 14-wire lower-bound subcase | With the first 49 comparators fixed, no tail of zero or one comparators sorts. Lean and NanoDa. |

The [multi-comparator state certificates](state-certificates/README.md) extend the same SAT proof path to 4, 9, and 14 wires. They include the full four-wire lower bound and a 14-wire prefix with three free comparators.

The [packed construction proofs](packed-constructions/README.md) check every input to the published 9-, 10-, 14-, and 16-wire networks in Lean and NanoDa.

The [raw SAT replay](raw-sat/README.md) verifies the full three-wire lower bound directly and measures how streaming and frame clauses affect unrestricted search at nine and fourteen wires.

The [ranked suffix certificates](ranked-suffixes/README.md) rule out a 50-comparator network with a fixed 44-comparator prefix. The paired search shows where earlier binary counterexamples reduce rounds and where the search budget is still exhausted.

The [normalized SAT replay](normalized-sat/README.md) proves the pruning rules and checks a raw certificate for the full four-wire lower bound in batches. The previous proof of the same bound used reachable states.

The [output-set certificate](output-sets/README.md) verifies the full five-wire optimum in both kernels. Treating the sampled outputs as a set reduced the five-wire search to 580 states.

The [subset certificate](subset-bounds/README.md) rules out a completion of length at most eight after fixing the first 42 comparators. It uses 13 terminal representatives, each containing an unsorted word.

The [prefix symmetry proof](prefix-symmetry/README.md) gives three representative starts that cover unrestricted networks with at least four wires. The examples replay the full four-wire lower bound and bind a separate fixed-first SAT proof to the unrestricted three-wire lower bound.

The [composed prefix certificate](composed-bounds/README.md) fixes only the first 40 comparators and rules out every completion with at most ten more. Both kernels replay all 15 proof components independently. The combined export passed the statement comparison and reached the timeout during Lean replay.

The [packed prefix certificate](packed-bounds/README.md) fixes the first 38 comparators and covers twelve more slots. Both kernels replay 152 components, including the implications connecting this proof's bounded path segments. The combined export exceeds the 16 MiB gate.

The [exact CNF and chronological RUP proof](raw-proof-bundles/README.md) checks equality with all 6,487 original clauses for a five-wire subcase and replays the necessary part of the solver's 950,179-byte LRAT log in 129 components. The joined lower-bound export exceeds the 16 MiB gate.

The [nine-wire transfer](raw-proof-bundles/README.md#nine-wire-transfer) uses the same raw certificate path. It replays one complete packet for the first 21 comparators and all continuations with up to three more.

The [fourteen-wire raw certificate transfer](raw-proof-bundles/README.md#fourteen-wire-formula-transfer) checks all 15,535 clauses and replays 69 chronology and composition components for the fixed 47-comparator prefix. The joined export exceeds the 16 MiB limit. The same evidence compares all 31 subsets of the five unsorted output representatives.

The [terminal normalization theorem](terminal-normalization/README.md) proves a reusable pruning rule for comparators with no later shared wire. The experimental SAT constraints derived from that rule produced larger proof logs in the tested nine- and fourteen-wire scopes.

## Why the SAT proof supports a sorting claim

The [zero–one theorem](../../docs/examples/lean-sorting-network/Network.lean) proves that thresholding commutes with every comparator and hence with their composition. An inverted pair in any decidable total preorder gives an inverted binary pair by thresholding at the earlier output. A separate lemma lifts Boolean words into natural inputs for the lower bounds.

The [one-step encoding](../../docs/examples/lean-sorting-network/OneStep.lean) includes the empty tail and every legal pair on the given wires. One variable represents each option. A clause requires at least one option, and a negative unit eliminates an option only if a listed binary word refutes it. If any tail sorts all inputs, setting only its variable true satisfies the formula. The admitted theorem equates the literal, ordered CNF in the submitted file with that scoped encoding. The proof uses the equality to carry UNSAT to the sorting statement. Each scope uses two binary words. The fixed prefixes are explicit hypotheses of the results.

CaDiCaL 2.1.2 produced the ASCII LRAT logs with `--lrat --no-binary --plain`. The [Lean checker](../../docs/examples/lean-sorting-network/Rup.lean) proves soundness of the reverse unit propagation (RUP) steps and of the final empty clause. The [input parser](../../tools/rup-proof.mjs) accepts bounded ASCII DIMACS with one clause per line and LRAT additions with positive hint IDs. It tracks deletions and rejects references to removed records. The Lean model retains the entailed clauses. RAT additions and other LRAT encodings are outside this adapter's scope. The public replay computes source hashes from the CNF and log, and the separate-kernel command rechecks the generated proof. [Invalid log](frozen.json) · [Wrong formula control](controls.json)

## Measured replay

The standard Lean LRAT checker proved the two-clause contradiction during kernel reduction. Its solution export was 27,491,986 bytes, above the 16 MiB admission gate. On the same formula the RUP proof exports 2,611,507 bytes, a 90.5% reduction, and both kernels accepted it. Removing a hint or pairing the valid log with a satisfiable formula failed kernel reduction and produced no packet. [Metrics](measurements.json)

| RUP proof | Solver propagations | LRAT bytes | Lean compile peak (bytes) | Solution export (bytes) | Independent replay (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Contradictory units | 1 | 10 | — | 2,611,507 | 5.84 |
| 9-wire prefix | 37 | 125 | 192,405,504 | 6,067,422 | 10.29 |
| 10-wire prefix | 46 | 152 | 225,267,712 | 6,076,425 | 9.75 |
| 14-wire prefix | 92 | 290 | 657,014,784 | 6,134,028 | 14.23 |

## Reproduce offline

Build the two images once. This preparation may fetch pinned dependencies.

```powershell
docker build --target dev -t truth-harness:sorting .
docker build --platform linux/amd64 --target export-admission -f tools/lean-prefix-check.Dockerfile -t truth-harness:lean-export-admission .
```

Run the executable evidence and search offline. The replay compares the generated sources to the published receipts, and the next command runs the kernels.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/replay.mjs
$p = '.truth-harness/sorting-9-replay'
./evidence/sorting-network/replay-proof.ps1 -Case nine -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case nine -Directory $p -Replay
```

Use `ten`, `fourteen`, or `units` with a fresh directory to check the other accepted packets. Use `invalid` and `wrong-formula` with fresh directories to run the rejection controls. The first call exports the proof, and `-Replay` checks that export against a freshly generated trusted statement in new containers. Complete exports are regenerated locally from the published source and certificate files.

## Research status

The preprint reports a lower bound of 50, and the published 51-comparator network replays locally. The frozen target asks whether a network of size at most 50 exists. The deletion-and-replacement search completed all 229,551 scheduled evaluations. It used binary witnesses to reject 222,808 candidates before full enumeration and exhaustively checked the remaining 6,743. The saved slices report each deleted index and the work done. Neither this neighborhood nor the 49-comparator prefix admits a candidate. Other 50-comparator networks remain unresolved. [Search plan](search-plan.json) · [Replay result](search-result.json) · [Preprint and author artifacts](https://www.mefyi.com/papers/sorting-networks-14-inputs-50/)

A second bounded search tested every pair of replacements after one deletion. The cached and direct screens agreed on all 506,047,500 scheduled evaluations and found no candidate. [Two-replacement replay](neighborhood/README.md)

The deeper search covered 141,758,803,326 scheduled evaluations across nine three-replacement slices of the 51-comparator construction and all two-deletion, up-to-two-replacement slices of the 52-comparator construction. Both focused repair arms found the same schedule with six counterexamples. Global existence remains unresolved. [Deeper replay](deep-neighborhood/README.md)

The split repair search reuses those six counterexamples and the earlier witness banks to join two edits per half. The two named scopes finish without a valid repair. A matched trial uses more earlier witnesses and sends fewer pairs to the verification stage. [Split-repair evidence and replay](split-repair/README.md)

The published 9-wire optimality result also has a full offline replay with Harder's Isabelle-extracted checker. The 12,014-step certificate establishes the missing lower bound for every 9-wire network. The Lean/NanoDa SAT path currently covers the fixed-prefix cases. The original SAT argument covers 914,444 representative prefixes of length 14, and the authors' separate generate-and-prune log is 747 MB compressed. [Full lower-bound replay](full-nine/README.md) · [Original SAT proof](https://arxiv.org/abs/1405.5754) · [Authors' logs and verification](https://imada.sdu.dk/u/petersk/sn/)
