# Exact cost counts for two disjoint DAG routes

Use the checker to count vertex-disjoint path pairs by total cost when each route has a fixed source and target. The input is a directed acyclic graph with signed integer edge costs. A returned cost histogram gives the count at every total cost, the minimum, and how many pairs attain it.

```text
node tools/disjoint-dag-cost-spectrum.mjs [--term-budget integer] [--at-most integer] query.json [certificate.json]
```

A `truth-harness.disjoint-dag-cost-spectrum.v0` query has `vertex_count`, `sources`, `targets`, and `edges`. Number the vertices from 0 in a topological order and supply two entries in each terminal array, in pair order. An edge is `[from, to, "cost"]` with `from < to`. The graph can skip positions in that order. Edges with repeated ordered endpoints are rejected. A route whose terminals agree has length zero and occupies its terminal. The checker includes common endpoints in the collision rule.

With a query alone, the report contains a `certificate`. For independent replay pass the original query and the certificate object saved as a JSON file. It binds the original query bytes and has three fields. `independent` lists `["cost", "count"]` entries for all pairs ignoring conflicts. `first_collision` groups the full pair counts by their earliest common vertex. `disjoint` counts only the pairs that share no vertex. Terms appear in ascending integer cost order and vertex groups appear in topological order.

The executable uses sparse Laurent polynomials with exact integer exponents and coefficients. It checks inputs up to 64 KiB, 128 vertices, and 1,024 support terms per intermediate row by default. The term budget may be lowered. A run also has a shared one-million coefficient-update cap and a 64 KiB replayable certificate limit. Exit codes are 0 for accepted, 1 for rejected, 2 for malformed input, and 3 for limited work. A limited report has no routing conclusion. Either input may use `-` for stdin, once per call.

## Why the subtraction works

Let `P(u,v)` count the paths from `u` to `v` by cost. Each edge shifts the exponent by its signed cost. A path of length zero contributes the cost-zero monomial at its endpoint. The product of the two unrestricted prefix polynomials at `v` counts every pair of paths ending there.

Every intersecting prefix pair has a unique earliest common vertex `u`. If `u < v`, the two paths after `u` start together and move to later vertices. Gluing those suffixes to prefixes with first collision at `u` preserves that first collision. Subtracting the earlier classes leaves exactly the prefixes first colliding at `v`.

```text
F(v) = P(source[0],v) P(source[1],v)
       - sum over u < v of F(u) P(u,v)^2

disjoint = P(source[0],target[0]) P(source[1],target[1])
           - sum over v of F(v) P(v,target[0]) P(v,target[1])
```

The sums can omit vertices outside either route's forward and backward support. An earlier vertex that can contribute to a retained collision can also reach both targets through that collision vertex. Every complete colliding pair is subtracted once.

The first-collision idea follows existing algebraic path-counting work. This implementation evaluates the two-pair identity over signed-cost polynomials and retains exact multiplicities for the prescribed pairing. [Cao, Qi, and Wang, Section 4 and two-path discussion](https://arxiv.org/html/2611.02154v1#S4)

Lean and NanoDa check the first-common-vertex classification, preservation under gluing, coefficient partition, and signed-cost convolution. Executable replay evaluates the recurrence and compares all coefficient arrays. The bound and counts are exact runtime evidence for the serialized graph. Formal verification of the executable recurrence and JSON conversion remains open. [Frozen comparisons and replay](../evidence/disjoint-dag-cost-spectrum/README.md)

## Check a cost ceiling

Use `--at-most C` to check coefficients through the supplied signed integer cutoff. The checker computes vertex potentials in topological order from an implicit zero-cost start at every vertex. It verifies that each reduced edge cost `w(u,v) + p(u) - p(v)` is nonnegative. Telescoping shifts both routes' total cost by the sum of their endpoint potential differences. The checker adds this shift to `C` and prunes polynomial terms above the shifted cutoff. Nonnegative costs ensure a pruned exponent can never contribute to a retained exponent through a later product. [Johnson's reduced-cost transformation](https://dl.acm.org/doi/10.1145/321992.321993)

A capped certificate carries its cutoff in `at_most`. Replay reads that value automatically and checks any explicit cutoff against it. All displayed costs are converted back to the original units. A nonempty disjoint spectrum gives an exact global optimum and its multiplicity, along with `pair_count_at_or_below`. An empty capped spectrum yields `no-pair-at-or-below` and the integer lower bound `C + 1`. Uncapped replay still reports `pair_count` and gives global infeasibility when the complete spectrum is empty. [Signed negative-exit case and capped controls](../evidence/disjoint-dag-cost-cap/README.md)

Lean and NanoDa check telescoping for typed walks and that filtering nonnegative factors preserves every convolution coefficient through the cutoff. Exact replay validates the reduced edges, integer arithmetic, and the cutoff in the serialized certificate. [Telescoping receipt](../evidence/disjoint-dag-cost-cap/kernel-potential-receipt.json) · [Truncation receipt](../evidence/disjoint-dag-cost-cap/kernel-cap-convolution-receipt.json)

## Recover and check an optimal path pair

```text
node tools/disjoint-dag-witness.mjs find query.json spectrum-certificate.json
node tools/disjoint-dag-witness.mjs check query.json witness.json
```

The search starts by replaying a full or capped spectrum that certifies an optimum. It tries deleting a group of edges and runs a capped spectrum on the smaller graph at the known optimum. A positive count lets it keep the deletion. A group that cannot be removed is divided until each kept edge is necessary. Further deletions preserve the failure of a rejected single-edge deletion. At completion, any remaining optimal pair uses every kept edge. Vertex disjointness then identifies its two paths in the reduced graph. This is an exact self-reduction based on edge removal. [Cao, Qi, and Wang on extraction from path polynomials](https://arxiv.org/html/2611.02154v1#S1)

Save the `witness` field and pass it to `check`. The checker binds the input query bytes and verifies the two paths, endpoints, disjointness, and original cost without running the spectrum algorithm. Its feasible upper bound meets the spectrum's lower bound. The search defaults to 128 deletion probes, supports a `--max-probes` limit and `--term-budget`, and accepts `--individual` for the per-edge baseline. Resource-limited searches retain the checked lower bound. [Frozen probe comparison and replays](../evidence/disjoint-dag-witness/README.md)

## Bind an optimum proof to concrete input

```text
node tools/disjoint-dag-kernel-input.mjs query.json witness.json price.json
```

The preparer accepts a canonical graph, its checked witness, and a single-vertex price packet. Use compact JSON followed by one LF. Query keys appear as `schema_version`, `vertex_count`, `sources`, `targets`, and `edges` in that order. Witness keys appear as `schema_version`, `query_sha256`, `cost`, and `paths`. The `truth-harness.disjoint-dag-single-price.v0` proof hint contains `query_sha256`, `vertex`, a nonnegative integer `amount` string, and two arrays of signed integer potential strings in vertex order.

Each pair's potential is zero at its source. Across every edge, its increase is at most the edge cost plus the arrival price. Summing along the paid paths bounds each route. At most one route pays the chosen vertex price, so the two target potentials minus that price give a lower bound. If it meets the checked upper bound, the preparer emits `challenge_source` and `solution_source`. A gap stays visible as a bounded result.

The generated theorem states that typed graph and witness values serialize to the exact supplied JSON texts. It proves the reported witness cost and a matching lower bound on all disjoint path pairs in that graph. The independent Lean encoder checks both text equalities inside the theorem. The proof checks the charged edge inequalities and witness in the kernels. Admission uses the current resource limits of the offline proof lane. The method applies when one supplied price and checked potentials close the bound. [Concrete example and offline replay](../evidence/disjoint-dag-kernel-input/README.md)

## Check where pairwise cost spectra stop composing

The frozen three-pair comparison gives identical signed pair spectra and first-collision buckets for two commodity-restricted DAGs. One has two disjoint triples at cost two and the other has zero. The kernel-checked Boolean relation preserves the choice identities that aggregated pair counts omit. [Frozen comparison](../evidence/three-pair-marginals/README.md)

Cao, Qi and Wang's full recurrence retains the endpoints of paths outside a first collision. The three-route checker uses it to replay exact signed spectra with an optional cutoff. The evidence separates pair-only and simultaneous three-way events and keeps the ownership mask on every edge. [Three-route checker and replay](../evidence/three-route-cutoff/README.md) · [Published enumerating polynomial and recurrence](https://arxiv.org/html/2611.02154v1#S4)
