# Exact cost counts for two disjoint DAG routes

Use the checker to count vertex-disjoint path pairs by total cost when each route has a fixed source and target. The input is a directed acyclic graph with signed integer edge costs. A returned cost histogram gives the count at every total cost, the minimum, and how many pairs attain it.

```text
node tools/disjoint-dag-cost-spectrum.mjs [--term-budget integer] query.json [certificate.json]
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
