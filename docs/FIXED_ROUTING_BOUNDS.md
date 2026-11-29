# Fixed-pair routing evidence

Use this handoff for the existing capacitated DAG query with `pairing: "fixed"`. Row `i` must send one route from `source_vertices[i]` to `target_vertices[i]`. Costs are signed integers and each arc capacity limits the total number of routes using that arc. The query, graph, and packet limits follow the [capacitated routing checker](CAPACITATED_ROUTING_CERTIFICATES.md).

## Give each agent a typed task

| Task | Target and input | Checked result |
| --- | --- | --- |
| `lower` | The derived interchangeable-destination query. Supply an integral flow and residual potentials for its exact query bytes. | A minimum for the relaxed query and a lower bound for the original fixed-pair cost. |
| `upper` | The exact original fixed-pair query. Supply a route family with one path for each prescribed pair. | A feasible fixed route family and its exact cost, which supplies an upper bound. |
| `replay` | Both submitted modules for the same original query. | Equal bounds establish the fixed optimum. A strict interval leaves optimality open. |

`plan` gives the original claim and the two input contracts. For the lower task, the planner derives the complete `query_json` string by changing only `pairing` to `interchangeable`. The existing capacitated flow verifier checks that input and binds the result to the derived query hash. For the upper task, the original query hash binds the route witness to the fixed pairs. A feasible original route family also admits a relaxed flow at the same cost, so the checked relaxed optimum lower-bounds every original feasible route family.

The upper witness schema is `truth-harness.fixed-routing-witness.v0`. It contains `query_sha256` from the original claim and `paths`, the path arc-index arrays in original source order. Each path follows the directed arcs in order and ends at its prescribed target. Replay counts shared use by arc index, so parallel arcs retain separate capacities. A lower-bound result alone leaves original feasibility open. The aggregate flow decomposition can arrive at different destinations even if the bounds happen to agree.

## Replay and interpret

```text
node tools/fixed-routing-handoff.mjs plan <fixed-query.json>
node tools/fixed-routing-handoff.mjs lower <fixed-query.json> <relaxation-certificate.json>
node tools/fixed-routing-handoff.mjs upper <fixed-query.json> <fixed-witness.json>
node tools/fixed-routing-handoff.mjs replay <fixed-query.json> <relaxation-certificate.json> <fixed-witness.json>
```

Each input is at most 64 KiB of UTF-8 without BOM. One input may be `-` for stdin. Exit `0` means the requested evidence replayed or the plan is ready. Exit `1` means rejection or inapplicability, and `2` means invalid input or I/O. Check `conclusion` before using the receipt. A replayed `bounded` receipt carries an interval. Only `conclusion: "optimal"` carries a top-level `objective` for the original claim. Nested receipts preserve each checked result, including a valid module when the other module failed.

The scope is exact runtime checking of a supplied graph and evidence. The receipt records `proof_checker_backed: false`. Certificate search and general fixed-pair infeasibility are open in this handoff. When a valid relaxation stays below the original feasible cost, a stronger source-specific lower bound is needed.

For a capacity-one bottleneck on a DAG, the [bottleneck branch checker](BOTTLENECK_ROUTING_BOUNDS.md) can strengthen the lower bound while retaining the same fixed-route witness.

The [public composition packet](../evidence/fixed-routing-composition/README.md) contains the original and relaxed inputs, unedited submissions, nested receipts, and offline Docker replay. The tight case's fixed route family uses one cost −2 arc, the cost 1 continuation, and two direct routes. [Case inputs and receipts](../evidence/fixed-routing-composition/scored.json)

```truth-harness
expect: exact-computed
compute (-2) + 1 + 4 + 3
```
