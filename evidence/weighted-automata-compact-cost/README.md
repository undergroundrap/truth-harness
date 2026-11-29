# Fit a wide least-cost witness within the packet limit

The final 32-state test combines the tight length-31 example with a signed conjugate model. Positive integer advance weights have 48 digits, and the conjugated machine's basis rows are dense. The two outputs on the cheapest distinguishing word are exact 1,458-digit integers. The word is `a` repeated 31 times, with cost 31 under unit letter prices.

| Measure | Value |
| --- | ---: |
| Input query | 17,617 bytes |
| Dense tagged certificate | 373,476 bytes |
| Prefix-linked tagged certificate | 8,519 bytes |
| Basis rows | 31 |
| Scalar operations, discovery / replay | 90,804 / 49,334 |

The previous encoding exceeds the 64 KiB certificate limit. The new layout reconstructs the same tagged basis from links, recomputes the two outputs at the claimed word, and verifies every required closure below the bound. The earlier dense format is still selected whenever it fits. The independent integer oracle checks the similarity transformation and explains all **2,147,483,647** cheaper words through the underlying cycle counts.

A separate fixed-seed audit compares 512 small signed rational pairs against an independent exhaustive oracle through their proved finite horizons. Across 10,740 word evaluations, it finds 116 equivalent pairs and 396 distinctions. It includes 214 cases with a free letter and 366 zero-minimum distinctions. The counts from this audit serve as regression evidence. [Audit generator](audit.mjs) · [Independent oracle](audit.py)

The replay rejects a forward link, an unknown link label, a missing below-bound transition, a false word cost and a stale certificate. This stress case extends the existing finite-horizon result and contributes zero to the tally. [Frozen construction and expected outcomes](suite.json) · [Exact receipts and work](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-compact-cost/replay.mjs
```

The established cost-tag theorem applies to the reconstructed rows. The serialized prefix links and concrete input use exact replay. The canonical cost bridge requires the dense certificate shape for kernel input generation. [Cost-tag theorem and evidence](../weighted-automata-minimum-cost/README.md)
