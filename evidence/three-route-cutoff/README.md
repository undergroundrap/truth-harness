# Replay exact signed cost cutoffs for three fixed routes

Fix three source–target pairs on a topologically numbered simple DAG. Every arc has a signed integer cost and a three-bit ownership mask. A route may traverse an arc if its bit is set. A tuple is feasible when no two routes share a vertex. The checker computes the independent cost spectrum, the first collision spectrum by vertex and exact set of meeting routes, and the feasible cost spectrum. The same interface checks a submitted certificate bound to the exact graph bytes. [Frozen cases and expected outcomes](suite.json) · [Exact replay and comparison](scored.json)

## First collision recurrence

Append a zero-cost private source and sink for each route. For any three endpoints, take the product of their independent prefix series. Subtract earlier first collision contributions to obtain the prefixes that remain disjoint before the current meeting. A first collision fixes the meeting vertex and the subset of routes visiting it. Two routes can meet while the third ends earlier or uses an arc that jumps strictly over the meeting. All three routes may meet at the same vertex. The crossing extension preserves the full prefix coefficient, including its dependence on the third route's last earlier vertex. This specializes the published first-event decomposition to three masked routes. [Cao, Qi and Wang, Theorem 4.1 and Lemma 4.2](https://arxiv.org/html/2611.02154v1#S4)

The capped run reuses the checked two-route reweighting. For each arc the shared potential satisfies \(w(u,v)+p(u)-p(v)\geq 0\). The same potential adjusts all three routes, so an original cutoff \(C\) becomes \(M=C+\sum_i(p(s_i)-p(t_i))\). Each complete tuple acquires this same offset. For \(M\geq 0\), work modulo \(X^{M+1}\) over integer coefficients. Addition, subtraction, and multiplication preserve the coefficients with exponent at most \(M\). The published recurrence uses only these operations. A negative \(M\) excludes every tuple. With no cap, signed exponents are retained. [Two-route potential and convolution proof](../disjoint-dag-cost-cap/README.md)

Lean and NanoDa independently replay the first-event gluing statement for three route fragments and the staged cutoff statement for nonnegative exponent triples. The gluing theorem preserves the exact meeting mask and proves the earlier scan has no collision. The cutoff theorem preserves each complete term through factor and intermediate-sum filtering. The graph encoding, division-free recurrence implementation, and serialized spectra are checked by exact replay and the independent oracles. [First-event kernel receipt](kernel-first-event-receipt.json) · [Cutoff kernel receipt](kernel-cutoff-receipt.json)

## Frozen controls

- **Simultaneous collision.** At vertex 3, one of the eight independent tuples visits with all three routes. It contributes exactly once to mask 7 at cost −2. Other tuples populate masks 3, 5, and 6. The four feasible tuples have costs 3, 4, 5, and 7.
- **Negative exit.** A route pays 100 before receiving −110. There are 51 feasible tuples and a unique optimum of −8. The independent tuple at −15 collides. The cap of −9 proves a lower bound of −8, and the cap of −8 verifies the optimal coefficient.
- **Commodity ownership.** Under the stated masks no tuple meets the cutoff −3. Granting every route all edges admits a tuple at −3. Its certificate rejects against the original query. Moving the simultaneous event to a pair mask, changing the cutoff, and adding an above-cutoff coefficient also reject.

The complete joint frontier advances every route at the earliest currently occupied real vertex. Once it advances, all unfinished routes lie strictly later, so the current occupant set decides the first event. The oracle uses original signed costs and independent suffix minima to prune caps. A separate exhaustive enumeration checks the three frozen inputs and 192 deterministic small graphs, including 97 feasible graphs. All 3,365 enumerated tuples and 576 audit cutoff comparisons agree. [Oracle source](oracle.py) · [Replay output](scored.json)

| Negative-exit replay | Coefficient updates | Peak retained states | Peak retained coefficients | Maximum support of one row | Certificate bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| First event, full | 187 | 48 | 100 | 35 | 979 |
| Joint frontier, full | 310 | 52 | 52 | 34 | 979 |
| First event, cutoff −8 | 79 | 48 | 50 | 2 | 270 |
| Joint frontier, cutoff −8 | 38 | 2 | 2 | 1 | 270 |

The methods serialize the same checked coefficients. Retained states count nonempty stored rows or pending frontier keys. The coefficient count excludes transient products and the frontier row currently being expanded. The capped first-event run also checks 110 arcs while constructing and verifying the potential. The frontier computes a suffix minimum for each reachable route vertex. These are operation and space counts. The joint frontier uses less work and retained memory on the capped negative-exit input. A two-term budget accepts the capped recurrence and refuses its full spectrum.

## Replay

```powershell
docker build --target dev -t truth-harness:three-route-cutoff .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:three-route-cutoff node evidence/three-route-cutoff/replay.mjs
```

The standalone tool also accepts a query JSON file or standard input, with a cutoff and certificate as optional arguments.

```text
node tools/three-route-spectrum.mjs [--term-budget integer] [--at-most signed-integer] [--potential shared|suffix] <query.json|-> [certificate.json|-]
```

The query schema is `truth-harness.three-route-spectrum.v0`. Use `vertex_count`, three `sources`, three `targets`, and `edges` with entries `[from, to, "signed_decimal_cost", mask]`. Each arc is unique and strictly forward. Mask weights are 1, 2, and 4. The tool caps packets at 64 KiB, graphs at 128 vertices, support at 1,024 terms per row, and coefficient updates at one million. A resource refusal is distinct from an empty feasible spectrum.

Build the pinned [proof image](../../docs/LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof) and select new packet directories for the first export.

```powershell
$example = 'docs/examples/lean-three-route-cutoff'
foreach ($theorem in @('three_route_first_event_glue', 'three_route_staged_cutoff_exact')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$example/Challenge.lean" -Solution "$example/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$example/Challenge.lean" -Theorem $theorem -Packet $packet
}
```

The held-out comparison uses per-commodity suffix potentials to lower coefficient work. Monotone cuts and replayed counts also recover an explicit cheapest triple. Formal binding to submitted graph bytes, larger commodity sets, and reducing retained prefix rows remain open. [Suffix-potential replay](../three-route-suffix-potentials/README.md) · [Explicit witness replay](../three-route-cut-witness/README.md)
