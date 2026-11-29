# Transfer labeled DAG path counts to weighted automata

The frozen chain and split DAG count the same source-to-sink paths for each word over `a,b`. A labeled arc carries its exact parallel-edge multiplicity. Summing parallel contributions into each labeled adjacency matrix turns a path count into a weighted automaton output. A graph-only change to the internal routing preserves the profile. Adding one parallel exit edge creates a cheapest distinction on `aabaaaaa` of cost **10**.

| Equivalent pair | Forward rows | Reverse rows | Forward bytes | Reverse bytes |
| --- | ---: | ---: | ---: | ---: |
| Frozen layered network | 14 | 9 | 4,286 | 2,606 |
| Separately frozen reverse holdout | 12 | 9 | 2,940 | 2,078 |

The main forward and reverse equality replays use 216 and 192 scalar operations. Both proofs cover every word. Reversing the edges and exchanging the endpoints reverses the word. Letter costs are additive and unchanged by reversal. The edited witness costs 10 in either direction. Its cost certificate uses 4,011 bytes forward and 5,828 bytes in reverse, so the smaller direction depends on the claim.

The independent Python oracle computes path counts directly on the labeled edges across all 511 words of length at most eight. The layering excludes accepting longer words. The main graph represents **256072712496398886326638835521569243924404129249361** paths in total and the added edge changes 64 word coefficients. The oracle loops over compressed arc multiplicities. [Frozen graph](suite.json) · [Frozen holdout](reversed-holdout.json) · [Receipts and work](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-labeled-dag/replay.mjs
```

Lean and NanoDa establish that summing typed parallel arcs into matrices preserves the path series and that transposition reverses word semantics. The concrete edge parser, topological and alphabet checks, and instantiated equivalence and cost certificates replay exactly. The stale certificate, backward edge, unknown label and equal-output word reject. The graph contributes one new in-house case. The alternate input is a holdout for the same technique. Forward and backward spaces are standard weighted automata methods. [Path theorem](kernel-path-receipt.json) · [Reversal theorem](kernel-reverse-receipt.json) · [Kiefer, Sections 2–3](https://arxiv.org/pdf/2009.01217)
