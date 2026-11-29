# Carry language state across mandatory routing bridges

The signed parity blocks have an earlier checked local optimum of zero. The language now requires each commodity to use a number of private fallbacks divisible by three. Sending the locally cheapest triple through all four blocks would cost **−6** after bridges. The first commodity finishes in state **1** and the witness rejects. Exact transfer across the separators gives optimum **5**. Changing a single mandatory bridge label changes the optimum to **4**. [Frozen case and bridge control](suite.json) · [Replay and witnesses](scored.json)

| Case | Feasible triples | Optimum | Optima | Direct frontier updates | Block and transfer updates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four blocks | 912 | 5 | 192 | 1,600 | 696 |
| One edited bridge label | 1,104 | 4 | 192 | 1,461 | 695 |
| Seven blocks | 2,235,912 | −1 | 13,440 | 20,090 | 4,605 |

The 84-vertex holdout has **345,948,408** language-admissible triples before imposing physical disjointness. The direct frontier peaks at 2,205 pending coefficients. The largest transfer table contains 379 coefficients and the local frontier peaks at 21. The transfer also retains local summaries and the adjacent tables during convolution. All three disjoint certificates match the direct frontier byte for byte. The independent oracle examines the 27 combinations in one 12-vertex block and combines their profiles using complete fallback counts. [Frozen holdout](holdout-suite.json) · [Independent oracle](oracle.py)

## When a local spectrum can be reused

Each lane has one owned crossing arc at each separator. All selected bridges join adjacent blocks. Every label acts as addition by a fixed offset modulo the corresponding automaton's state count. The local frontier groups exact disjoint costs by the three final states reached from zero. These offsets can be added to any incoming states. The checker convolves costs and state offsets, adds the signed bridge costs and label offsets, and selects accepting terminal states. Each case uses a single local block replay. A nontranslation automaton or a claimed separator with an extra crossing fails the transfer's applicability check. [Transfer checker](../../tools/three-route-language-series.mjs)

Lean and NanoDa replay three dependencies. The mandatory-bridge theorem splits a labeled path and threads the exact state through the bridge. The word theorem gives its cyclic displacement. The arithmetic bounds handle four blocks, the edited bridge, and seven blocks. They use at least one fallback per block, which follows from the earlier checked unlabeled lower bound of zero and the all-cheap cost of −1. The concrete witnesses and complete counts have exact replay. A follow-up admits the entire 48-vertex base optimum in both kernels. [Bridge proof](rw_split_at_mandatory_bridge-receipt.json) · [Word proof](rw_cyclic_state_of_word-receipt.json) · [Residue bounds](rw_residue_floor_suite-receipt.json) · [Earlier block optimum](../three-route-cut-optimum/README.md) · [Full graph proof](../three-route-language-graph-proof/README.md)

## Replay

```powershell
docker build --target dev -t truth-harness:language-series .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:language-series node evidence/three-route-language-series/replay.mjs
```

The cutoff interface accepts signed ceilings and can feed its certificate to the earlier disjoint-only frontier. [Disjoint replay](../three-route-language-priced-cutoff/README.md)

The next holdout uses eight different block costs and certifies the exact suffix value for each residue. [Residue-conditioned bounds](../three-route-language-residue-bound/README.md)

```text
node tools/three-route-language-series.mjs --at-most 0 evidence/three-route-language-series/holdout-query.json
```

To regenerate the kernel sources, concatenate `Model.lean`, `Regular.lean`, and `RegularSeries.lean` with a blank line between files. Replace the selected theorem's body with `sorry` in the challenge. The exact source hashes appear in the evidence replay. Use the selected theorem name with the pinned [proof lane](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof).
