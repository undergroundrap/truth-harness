# Find a complete cut using a checked price-ceiling mixture

A frozen 24-vertex graph delays the useful parity split behind two private six-vertex prefixes. Both versions of the search receive the same canonical graph, optimum witness, and budget of **four Z3 queries**. The guided version also receives a checked weighted mixture. It skips **12** cuts, reaches threshold **14**, and supplies a complete six-arc proof. The unguided version spends its four queries on earlier cuts and leaves the interval **[−1, 0]** open. Lean and NanoDa accept the guided proof of optimum **0**. [Frozen trial](suite.json) · [Comparison and receipt](scored.json)

| Search | Z3 queries | Candidate cuts examined | Cut exclusions from exact mixtures | Branch mixture checks | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Unguided | 4 | 5 | 0 | 0 | Resource refusal |
| Guided | 4 | 13 | 12 | 18 | Complete cut at 14 |

The final unguided candidate reaches the query budget before its requested solver call. The guided counts include 18 exact checks on restricted child graphs after the root mixture is checked. The experiment measures solver calls and exact checks. [Recorded attempts](scored.json)

## How earlier evidence eliminates a cut

Group the relaxed families by the first commodity's crossing arc. Replay each group against the corresponding restricted graph and recompute its average arrival usage. If one restricted mixture still caps all price bounds below the witness cost, that cut cannot produce a complete price proof. A group that exceeds capacity supplies no such exclusion. Later cuts can separate these families and admit stronger bounds.

For every remaining branch, exact replay tries zero prices first. If a gap remains, Z3 proposes nonnegative integer arrival prices for the witness target. The search recomputes every suggested bound and prepares a typed proof only when every branch covers the target. The Lean proof checks the complete cut, the original witness, and its canonical input bytes. [Price-ceiling theorem and replay](../three-route-price-discovery/README.md) · [Checked cut theorem](../three-route-cut-optimum/README.md)

The whole graph has **54** independent and **26** feasible triples. The complete joint frontier and exhaustive oracle reproduce the exact spectra. The stale-mixture control rejects before running the search. The study is a continuation of the earlier parity comparison. [Query](query.json) · [Witness](witness.json) · [Guidance mixture](mixture.json)

## Replay

```powershell
docker build --target dev -t truth-harness:guided-cut .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:guided-cut node evidence/three-route-cut-discovery/replay.mjs
```

```text
node tools/three-route-cut-discovery.mjs --max-solver-queries 4 query.json witness.json mixture.json
```

Rebuild the accepted sources using the saved [cut-price packet](cut-prices.json) and the [cut proof commands](../three-route-cut-optimum/README.md#replay). The live solver may select another valid set of prices. The saved sources regenerate and replay the tested proof. A follow-up checks a graph whose every single cut leaves a gap and closes it using two cuts. [Serial bottlenecks](../three-route-serial-cuts/README.md)
