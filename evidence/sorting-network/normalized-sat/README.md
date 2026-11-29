# Verified symmetry rules and batched SAT replay

Truth Harness proves that the free comparator schedule can be normalized while retaining a solution of the same size bound. A nonadjacent final comparator of a sorting network can be removed. Choose a shortest sorting tail and, among tails of that length, one with the fewest out-of-order comparator pairs. Repeating a comparator consecutively is redundant, and consecutive disjoint comparators can commute into increasing order. The formula pads with identities after the real tail and checks adjacency of the last real comparator. These rules apply only to the free tail. [Final-comparator theorem](../../../docs/examples/lean-sorting-network/EndGame.lean) · [Normal-form theorem](../../../docs/examples/lean-sorting-network/Normalization.lean) · [Exact CNF](../../../docs/examples/lean-sorting-network/NormalizedCNF.lean) · [Codish, Cruz-Filipe, and Schneider-Kamp, Lemma 3](https://arxiv.org/abs/1411.6408)

## Proof results

Lean and NanoDa replayed the known three-wire lower bound with the final-slot rule. They also replayed the full four-wire lower bound from the normalized 1,609-clause formula and CaDiCaL's 46,468-byte LRAT log. The four-wire theorem covers every network with at most four comparators. The previously published five-comparator witness matches the bound. This is a second proof of the same optimum. [Three-wire receipt](three-final/receipt.json) · [Four-wire formula](four-batch/query.cnf) · [Raw solver proof](four-batch/proof.lrat) · [Four-wire receipt](four-batch/receipt.json) · [Earlier state-certificate proof](../state-certificates/README.md)

The batch checker uses an immutable clause index. Every base row is checked against the full ordered formula. Each proof row may use only earlier verified rows, and the last row must be empty. Separate reductions authenticate 34 base windows and 47 proof windows. The soundness argument composes their checked results. The source generator reads the bounded ASCII DIMACS and the positive-hint RUP fragment of LRAT. The typed statement binds the parsed clauses in order to the sorting model, and the replay independently checks the proof of that statement. [Proof of batch composition](../../../docs/examples/lean-sorting-network/RupBatch.lean) · [Frozen batch plan and mutation](batch-plan.json)

| Same frozen input | Check | Peak bytes | Result |
| --- | --- | ---: | --- |
| 230-clause raw three-wire | Exact formula equality and list RUP | 906,678,272 | Checked |
| 230-clause raw three-wire | Exact formula equality and indexed RUP | 304,254,976 | Checked |
| 230-clause raw three-wire | Exact formula equality and batched RUP | 259,121,152 | Checked |
| 1,609-clause normalized four-wire | Exact formula equality alone | 595,599,360 | Checked |
| 1,609-clause normalized four-wire | List RUP and indexed RUP, each alone | 1,073,741,824 | Both hit the limit |
| 1,609-clause normalized four-wire | Exact formula equality and batched RUP | 921,563,136 | 39.35 s compile |

The four-wire proof exported 11,528,017 bytes and independently replayed in 52.38 seconds. One repeat alongside the default suite timed out during export. Under the same input and axiom policy, the batch is the first path here to clear the four-wire memory limit. Changing the first derivation to cite itself fails kernel reduction in the first proof window. A separate positive control finds a five-comparator sorter for four wires. Restricting every comparator to be adjacent would lose this optimum because the reverse input has six inversions and one adjacent comparison can remove at most one. [Profile records](profiles.json) · [Control result](control.json) · [Frozen search budgets](endgame-plan.json)

## Unrestricted search

The frame, final-slot and normalized encodings were compared on the same frozen budgets at nine and fourteen wires. Every trial uses the least new failing binary word from exact candidate replay. All scopes that exhausted a budget remain unresolved on the SAT path. The separate extracted checker establishes the full nine-wire lower bound. [Paired search results](scored.json) · [Full nine-wire replay](../full-nine/README.md)

## Offline replay

Use the [sorting app and proof images](../README.md#reproduce-offline) built from the current checkout. The score replay regenerates both exact formulas and the trusted source digests. The proof commands admit fresh packets and run the independent kernels on demand.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/normalized-sat/replay.mjs
$p = '.truth-harness/sorting-normalized-four'
./evidence/sorting-network/replay-proof.ps1 -Case normal-four-batch -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case normal-four-batch -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case normal-three-final -Directory '.truth-harness/sorting-final-three'
./evidence/sorting-network/replay-proof.ps1 -Case normal-self-hint -Directory '.truth-harness/sorting-self-hint'
```

For a fresh solver run, build the [offline solver image](../raw-sat/README.md#offline-replay) and use `evidence/sorting-network/normalized-sat/replay.mjs --search known 3 normalized /evidence` in place of the raw replay command. Use `--search global 1 normalized /evidence` for the 14-wire target. The other encodings are `frame` and `final`. The proofs and search all use the existing Docker resource limits.