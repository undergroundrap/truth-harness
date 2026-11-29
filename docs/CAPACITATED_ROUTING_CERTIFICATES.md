# Exact capacitated routing certificates

Use this handoff for a directed acyclic graph with finite integer arc capacities, signed integer costs per unit, and interchangeable destinations. Each declared source sends one unit and each declared destination receives one unit. The source and destination sets are disjoint. Any source can serve any destination it can reach. A fixed source-to-destination pairing requires preserving source identity and returns `inapplicable`. Cyclic graphs are outside this handoff's scope.

## Route to the appropriate checker

| Original problem | Connection | Replay scope |
| --- | --- | --- |
| Independent nonnegative shortest route costs and distinct destinations | A shortest-path certificate establishes each reachable pair cost. An assignment certificate handles destination uniqueness. | [Weighted assignment handoff](EXACT_ASSIGNMENT_CERTIFICATES.md#replay-a-weighted-path-handoff) |
| Shared arc capacity and interchangeable destinations on a DAG | Count how many routes use each arc. The counts are an integral flow whose capacities, balance, and total cost can be checked together. | This handoff |
| Shared arc capacity and fixed source-destination pairs | The same aggregate flow can deliver the right totals while swapping the intended destinations. The source identity condition remains open. | Check a source-specific route family or use a verifier that retains the prescribed pairs. |

## Replay offline

```sh
docker build --target dev -t truth-harness:capacitated-routing .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:capacitated-routing node tools/capacitated-routing-handoff.mjs plan fixtures/flows/capacitated-routing-query.json
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:capacitated-routing node tools/capacitated-routing-handoff.mjs replay fixtures/flows/capacitated-routing-query.json fixtures/flows/capacitated-routing-certificate.json
```

The [query](../fixtures/flows/capacitated-routing-query.json) uses `truth-harness.capacitated-routing-query.v0`. Its `arcs` are `[from,to,"capacity","cost"]`, in input order. Parallel arcs keep their own indices. `source_vertices` and `target_vertices` have equal length and collectively distinct vertices. `pairing` is `interchangeable` or `fixed`, with matching indices prescribing the fixed pairs. The `plan` receipt binds the original query bytes and the derived balances and arcs, with net outflow `+1` at each source and `-1` at each destination.

The [certificate](../fixtures/flows/capacitated-routing-certificate.json) uses `truth-harness.capacitated-routing-certificate.v0`. Use the original `query_sha256` from `plan`, with one integer-string entry per arc in `flows` and one signed integer-string entry per vertex in `potentials`. `replay` checks the digest, the dimensions, and all capacity and conservation constraints before checking optimality. Each input is at most 64 KiB of UTF-8 without BOM. At most one input may be `-` for stdin. Canonical decimal strings may have up to 128 digits. The graph is bounded to 1,024 vertices, 4,096 arcs, and 64 pairs of terminals.

Exit `0` means `ready` or `replayed`, `1` means `inapplicable` or `rejected`, and `2` means `invalid` input or I/O. Replay returns the exact objective, an equal lower bound, and feasible routes as input arc indices. A failed certificate leaves the optimum unresolved. The CLI consumes evidence and does not search for flows, potentials, or infeasibility certificates.

## Why the bound transfers

Let `b[v]` be the required net outflow, `U[e]` the capacity, `c[e]` the cost, and `p[v]` the submitted potential. Define `r[e] = c[e] + p[from] - p[to]`. For any feasible flow, conservation gives `cost = Σ r[e] f[e] - Σ b[v] p[v]`. Minimizing each term `r[e] f[e]` over the interval from zero to `U[e]` gives the lower bound `Σ U[e] min(0, r[e]) - Σ b[v] p[v]`. A negative reduced cost must have a saturated arc, and a positive reduced cost must have zero flow. These are precisely the forward and reverse residual inequalities. They make the submitted flow attain the bound. [MIT notes on residual costs](https://ocw.mit.edu/courses/6-854j-advanced-algorithms-fall-2008/4064d889e5033a9915327a777d12b592_notes_flow.pdf)

Any feasible route family gives a feasible integral flow at the same cost. Conversely, from each source follow positive flow until an unsatisfied destination and remove one unit along the path. The residual balances preserve an escape from each visited intermediate vertex, and acyclicity rules out indefinite traversal or leftover circulation. This recovers one route per source and serves every destination while respecting the same arc capacities. The receipt binds this construction to the supplied input with `proof_checker_backed: false`.

The fixture replays at objective and lower bound 4. Its used negative-cost arc exercises the signed arithmetic. The checker behavior suite also covers invalid conservation, negative forward and reverse residual costs, and a fixed-pair scope refusal. [Focused tests](../tools/capacitated-routing-handoff.test.js)

```truth-harness
expect: exact-computed
compute 1 + (-2) + 1 + 4
```
