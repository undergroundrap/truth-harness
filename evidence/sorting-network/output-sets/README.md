# Output-set certificates for sorting networks

For a fixed list of sampled binary inputs, only the set of possible outputs matters to a sorting suffix. A comparator maps equal output words to equal output words. The Lean model proves that every word in a canonical output set comes from one of the sampled inputs. The rank checker then rules out every short tail by checking a positive remaining distance and a bound of one on how far each comparator can lower it. [Output-set model](../../../docs/examples/lean-sorting-network/OutputSet.lean) · [General rank checker](../../../docs/examples/lean-sorting-network/RankCertificate.lean)

## Five-wire optimum

Lean and NanoDa checked two matching results. The lower proof rules out every five-wire sorting network with at most eight comparators. The upper proof uses the nine-comparator construction discovered by the frozen solver run and checks sorting on all natural-number inputs. The known minimum is nine. Raising the initial rank from nine to ten was rejected during the local closure check, and admission produced no packet. [Recorded proofs and inputs](scored.json) · [Frozen mutation](output-set-control.json) · [Published construction](https://bertdobbelaere.github.io/sorting_networks.html#N5L9D5)

The lower-proof export was 8,060,532 bytes and independently replayed in 34.80 seconds. The two raw solver traces for the same lower-bound goal reached UNSAT with logs of 43,559,352 bytes for frames and 26,813,268 bytes after normalization. Both exceed the current 4 MiB input limit of the RUP parser. The checked five-wire lower bound uses output sets. The original SAT outputs can be regenerated offline. [Metrics and artifact hashes](metrics.json) · [Frozen SAT cases](holdout-five-plan.json)

## Held-out fixed prefixes

| Fixed prefix | Free comparators | Ordered sample tuples | Sets of output words | Outcome at the frozen samples |
| --- | ---: | ---: | ---: | --- |
| Five wires, no prefix | 8 | 43,176 | 580 | Refuted in both representations |
| Fourteen wires, first 44 | 6 | 424 | 321 | Refuted in both representations |
| Fourteen wires, first 42 | 8 | 3,680 | 2,183 | Refuted in both representations |
| Fourteen wires, first 40 | 10 | 45,559 | 18,651 | A sampled model is still possible |
| Fourteen wires, first 38 | 12 | 55,334 | 18,602 | A sampled model is still possible |

The state counts for sampled models are measured when the first model is found. The prefix-42 output-set proof reduced peak memory to 514,625,536 bytes and still hit the 60-second compile limit. With new counterexamples, both prefix-42 arms refuted their sample problems in about 1.04 million transitions. The prefix-40 and prefix-38 arms each reached the five-million-transition limit. These outcomes leave the unrestricted 50-comparator question open. [Frozen comparison](output-set-plan.json) · [Counterexample continuation plan](set-reuse-plan.json) · [Full replay](scored.json)

## Offline replay

Build the [sorting app and proof images](../README.md#reproduce-offline) from the current checkout. The score replay recomputes the state searches and checks the exact trusted-source digests.

```powershell
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 truth-harness:sorting node evidence/sorting-network/output-sets/replay.mjs
$p = '.truth-harness/sorting-sets-five'
./evidence/sorting-network/replay-proof.ps1 -Case sets-five-lower -Directory $p
./evidence/sorting-network/replay-proof.ps1 -Case sets-five-lower -Directory $p -Replay
./evidence/sorting-network/replay-proof.ps1 -Case sets-five-upper -Directory '.truth-harness/sorting-sets-five-upper'
./evidence/sorting-network/replay-proof.ps1 -Case sets-five-raised -Directory '.truth-harness/sorting-sets-five-raised'
```

To regenerate the raw SAT inputs and logs, build the [offline solver image](../raw-sat/README.md#offline-replay) and use `evidence/sorting-network/output-sets/replay.mjs --search-sat lower normalized /evidence` in place of the raw replay command. Use `frame` to reproduce the other raw output.