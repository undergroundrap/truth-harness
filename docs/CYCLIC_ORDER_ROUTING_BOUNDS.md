# Cyclic-order bounds for layered routing

Use the same fixed-pair query as the [complete frontier checker](LAYERED_ROUTING_CERTIFICATES.md). This method applies when every layer has the same width and the cyclic order of the labeled sources differs from that of their prescribed targets. Each layer is a ring in local index order. A stay or a move one position forward, including wraparound, is an ordinary move. Any other arc is a deviation.

## Check the lower bound

In one step, lift the occupied positions into increasing order on a line, repeating the first position one ring width later. Adding zero or one to each position leaves them in nondecreasing order because neighboring occupied positions are initially at least one apart. A repeat would be a collision, so every ordinary disjoint step preserves the cyclic order. The vacancies can move without changing this argument.

Let the floor of a transition be the cheapest arc cost in that transition. Every route pays at least that floor. If the terminal order differs, a feasible route family must take some deviation. Its surcharge over its own transition floor is at least the minimum deviation surcharge across the graph. The resulting lower bound is the sum of the floors over all pairs plus this single surcharge. If there are no deviations, different endpoint orders certify infeasibility. An empty transition also certifies infeasibility when the method applies. The argument allows signed integer costs.

The checker scans arcs and checks one optional route witness. A deviation may be inaccessible or unable to help realize the prescribed order. Its cost can still make the minimum surcharge loose. Complete frontiers remain useful when tighter bounds require reachability.

## Kernel replay of cyclic order

The formal theorem covers any finite number of labeled positions, any positive integer ring width, and any finite number of transitions. The initial positions must admit strictly increasing integer lifts within one turn of the ring. Destinations must stay distinct at each transition. If the final positions admit no lifts in the initial label order, some transition took a route to a position other than its current position or its successor modulo the width. [Formal statement](examples/lean-ring-order/Challenge.lean) · [Proof](examples/lean-ring-order/Solution.lean)

The proof carries over the checked adjacent-lift lemma. It applies the lemma to each pair in the lift, then to the same pair across the wraparound boundary. Induction extends the result to the whole schedule.

## Kernel replay of the cost bound

The cost theorem uses the deviation forced by the change in order. It assumes every move pays at least its transition floor and every deviation pays at least that floor plus the surcharge. It proves that the sum of all actual move costs is at least the sum of the floors for every pair plus one surcharge. The argument allows signed integer costs. [Formal statement](examples/lean-ring-order/Challenge.lean) · [Proof](examples/lean-ring-order/Solution.lean) · [Recorded acceptance receipt](../evidence/cyclic-order-routing/kernel-cost-receipt.json)

The typed graph theorem below derives those cost assumptions from arc membership and the two minimum scans.

Build the [pinned Lean image](LEAN_PROOF_LANE.md#check-and-replay-a-submitted-proof), then run the following commands from the repository root in PowerShell.

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-cost-example'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_schedule_cost_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_schedule_cost_lower_bound -Packet $packet
```

Both commands run offline and require acceptance from Lean and NanoDa. The acceptance suite, `./tools/lean-export-proof.test.ps1`, also checks that replacing the adjacent-lift proof causes the order theorem to fail and replacing the deviation proof causes the cost theorem to fail.

## Kernel replay of the endpoint test

The checker sorts endpoint labels by their forward offset from label zero, computed as `(position - anchor + width) % width`. Parsed endpoint positions are distinct and lie in `[0, width)`. The sort-and-rotate regression check compares the two order calculations on all 805 supported endpoint tuples. [Checker](../tools/cyclic-order-routing-bound.mjs) · [Regression check](../tools/cyclic-order-routing-bound.test.js)

Lean and NanoDa check the mathematical criterion for those sorted label arrays. Given two different arrays that start at label zero, cover all labels, and increase strictly by offset, relabeling both endpoints in the source array order gives valid source lifts and rules out target lifts in the same order. The proof uses the uniqueness of a strictly sorted enumeration and applies to any positive integer width. JavaScript parsing and sorting run through the exact checker and its tests. [Formal statement](examples/lean-ring-order/Challenge.lean) · [Proof](examples/lean-ring-order/Solution.lean) · [Recorded acceptance receipt](../evidence/cyclic-order-routing/kernel-endpoint-receipt.json)

Using the same pinned Lean image, run the endpoint check and replay from the repository root.

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-endpoint-example'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem relabeled_ring_endpoint_change -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem relabeled_ring_endpoint_change -Packet $packet
```

## Kernel replay of the typed graph

Each transition stores a list of directed arcs with bounded endpoints and exact integer costs. A feasible path family selects an arc from each transition for each label, uses its recorded endpoints, and has distinct destinations at every step. The floor is the minimum arc cost in that transition. The surcharge is the minimum cost above its own floor among all deviation arcs. When both scans give numeric results and the endpoint orders differ, the formal lower bound holds for every such family. The proof composes the endpoint and cost theorems and shows that relabeling preserves total paid cost. [Formal statement](examples/lean-ring-order/Challenge.lean) · [Proof](examples/lean-ring-order/Solution.lean) · [Recorded acceptance receipt](../evidence/cyclic-order-routing/kernel-graph-receipt.json)

The executable checker parses JSON, identifies each witness arc by its endpoint pair, checks the input digest, and runs its own minimum scans. The Lean theorem applies once the parsed widths, paths, charges, and endpoint orders are represented as the typed data and satisfy its premises. Soundness of that conversion and equivalence to the JavaScript implementation remain open. The theorem covers numeric bounds with `some` from each scan. The executable empty-transition and no-deviation cases have their own exact replay.

Using the pinned Lean image, run the typed graph check and replay from the repository root.

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-graph-example'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_graph_cost_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_graph_cost_lower_bound -Packet $packet
```

## Replay

```text
node tools/cyclic-order-routing-bound.mjs [--triple-projection] [--reachable-surcharge] [--weighted-surcharge] [--route-cost-surcharge] <query.json> [witness.json]
node tools/cyclic-order-routing-bound.mjs --vertex-prices prices.json <query.json> [witness.json]
```

The optional `truth-harness.layered-routing-witness.v0` object has `query_sha256` for the exact UTF-8 query bytes and `paths`, one array of layer positions per pair in source order. Replay checks the endpoints, arc existence, per-layer disjointness, and exact total cost. Each input is limited to 64 KiB. One input may be `-` for stdin.

Equal checked bounds certify an optimum. A strict interval reports `bounded` with both bounds. Without a witness, the result is `lower-bound` or `infeasible`. Exit 0 means accepted evidence, 1 means rejected evidence or an inapplicable query, and 2 means invalid input or an I/O error. The receipt has `proof_checker_backed: false` and records the number of arcs considered for the lower bound and zero enumerated joint states.

[Ring with Vacancies replay and comparison](../evidence/cyclic-order-routing/README.md)

## Four-route triple projection

Project the schedule onto each of the four triples of labels. Projection keeps the paths and their disjointness. Every triple with different endpoint orders must contain a deviating route. If all four triples change order, remove any one deviating label and apply the same argument to the remaining triple. The second deviation belongs to a distinct label, so the cost bound includes two surcharges even if the deviations occur in the same transition.

The optional flag recomputes the four order comparisons and lists the changed triples in the receipt. It charges two surcharges when all four change and uses the one-surcharge bound for other applicable inputs. It scans all deviation arcs, including unreachable ones. An optional feasible witness supplies the upper bound. [Frozen case, controls, and comparison](../evidence/ring-triple-projection/README.md)

Lean and NanoDa replay the four-triple argument and the signed sum bound given a floor and deviation surcharge for each paid move. The formal statement accepts injective projections that omit their designated labels and offset-sorted endpoints for each projected triple. The executable receipts use the JavaScript decoder, comparisons, and cost scan. [Formal statement](examples/lean-ring-order/Challenge.lean) · [Proof](examples/lean-ring-order/Solution.lean) · [Recorded acceptance receipt](../evidence/ring-triple-projection/kernel-triple-receipt.json)

Using the pinned Lean image, check and replay from the repository root.

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-triple-example'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_triple_cost_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_triple_cost_lower_bound -Packet $packet
```

## Reachable deviation surcharges

Use `--reachable-surcharge` to scan deviations that can lie on at least one path between a prescribed source and its own target. For each label, a forward pass starts at its source and a backward pass starts at its target. An arc is eligible for the label exactly when its origin passes the prefix test and its destination passes the suffix test for that same label. The passes follow the original graph arcs. They relax collisions between routes.

A move in a feasible path family passes both tests because that path supplies its own prefix and suffix. Consequently the minimum eligible surplus still bounds the surcharge for every paid deviation. The transition floors still use all arcs, and signed costs remain supported. A change of order with zero eligible deviations yields `no_reachable_deviation`. The receipt records each label's minimum eligible surplus, or `null` when the label has no eligible deviation. The numerical bound uses the minimum over all labels, multiplied by the inferred number of deviations. [Frozen comparison and controls](../evidence/ring-reachable-surcharge/README.md)

Lean and NanoDa check that every legal paid arc passes the two typed reachability recurrences. The executable independently computes the sets from parsed graph data. Equivalence of the parser and JavaScript loops to the Lean definitions remains open. [Typed graph model](#kernel-replay-of-the-typed-graph) · [Acceptance receipt](../evidence/ring-reachable-surcharge/kernel-reachability-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-reachable-example'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_paid_arc_passes_reachability -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_paid_arc_passes_reachability -Packet $packet
```

## Weighted cyclic-order surcharges

Use `--weighted-surcharge` to charge each potentially deviating label its own minimum eligible surplus. For any feasible schedule, its deviating labels hit every changed triple. Each distinct deviator pays at least its own minimum over eligible arcs, and every other move pays at least its transition floor. The minimum weight of a set hitting all changed triples is therefore a lower bound on total surplus. A label with no eligible deviation must remain outside the hit set.

The complement of a hit set preserves all triple orders. Take any retained label as the anchor. Preserving the triple orders with that anchor is equivalent to the other retained labels appearing in the same linear order from it, and preserving this anchored order also preserves all triples. Sets of at most two labels agree cyclically. Thus the maximum retained weight is the maximum weight of a common cyclic subsequence. Subtract it from total label weight to get the minimum hitting-set cost.

The checker tries each anchor and computes a maximum-weight increasing subsequence of target ranks in source order. It assigns each unavailable deletion a weight greater than the sum of all finite costs. A minimum deletion cost at least that large certifies infeasibility. The receipt reports the retained labels, the deletion cost, and the number of anchored states and rank comparisons. The calculation uses exact integers and cubic time in the number of labels. The current public graph parser supports at most four routes. [Frozen comparisons and exhaustive oracle](../evidence/ring-weighted-surcharge/README.md)

Lean and NanoDa check that a changed projected triple forces a deviation and that agreement of all triple comparisons is equivalent to the comparison from an arbitrary retained anchor. The exact oracle separately verifies the dynamic program on small orders. The executable's decoding, cost scan, and dynamic program run through exact replay. [Projected triple receipt](../evidence/ring-weighted-surcharge/kernel-projected-triple-receipt.json) · [Anchored equivalence receipt](../evidence/ring-weighted-surcharge/kernel-anchored-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
foreach ($theorem in @('changed_projected_triple_has_deviation', 'triple_agreement_iff_anchored')) {
  $packet = ".truth-harness/proofs/$theorem"
  ./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem $theorem -Packet $packet
  ./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem $theorem -Packet $packet
}
```

## Whole-route surcharges

Use `--route-cost-surcharge` to run an independent shortest-path calculation for each label on the layered graph. At each vertex the two states track the least cost of an ordinary-only prefix and the least cost of a prefix that has used at least one deviation. Both states use exact signed integers. A label's base is the smaller finite target cost. Its deviation penalty is the deviating target cost minus that base, or unavailable when no deviating path reaches the target. A label with neither category has no independent route and certifies infeasibility.

The bound sums all label bases and adds the same minimum-weight cyclic deletion cost using the new penalties. A feasible family pays each base, and each deviating label pays at least its penalty above that base. Their labels still hit every changed triple. This mode also checks same-order queries, for which a cover of weight zero is sufficient. The receipt records both route categories per label, the number of edge relaxations, and the chosen deletion bound. It counts zero joint routing states. [Frozen comparisons and controls](../evidence/ring-route-cost/README.md)

The typed route theorem shows that every paid prefix has a computed minimum in its own state and that this minimum is no greater than the prefix's actual cost. Lean and NanoDa replay the theorem. The JavaScript implementation additionally checks signed route minima against exhaustive individual paths on the frozen cases. It relaxes inter-route collisions when producing the lower bound and checks collisions explicitly in the optional upper witness. [Acceptance receipt](../evidence/ring-route-cost/kernel-route-category-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-route-category'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_route_category_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_route_category_lower_bound -Packet $packet
```

## Vertex price certificates

A price packet has schema version `truth-harness.layered-routing-vertex-prices.v0`, the query's `query_sha256`, and a `prices` array of `[arrivalLayer, position, amount]` tuples. Prices are nonnegative decimal integer strings. Layers run from 1 through the final layer, and positions must be within the layer's width. Each vertex may occur once. Unlisted vertices have price zero. Use one stdin input at most across the query, witness, and price packet.

With `--vertex-prices`, the checker adds a vertex's price to every incoming arc in the whole-route calculation. It applies weighted cyclic deletion to the resulting per-route costs, then subtracts the sum of all supplied prices once. A feasible family pays each vertex price at most once, so the adjusted lower bound minus the full price sum remains a lower bound for the original graph. The optional witness is checked at original arc costs. This includes same-order inputs. The receipt binds the price bytes by hash and shows the priced independent cost before deduction. The price-adjusted independent bound is reported as `cost_floor`, with the cyclic-order term recorded separately.

This is a Lagrangian relaxation of the vertex capacity constraints, composed with the ring's cyclic-order restriction. Fisher gives the general bounding method, and Lam and colleagues study single-agent pricing for a multi-agent path-finding solver. The ring checker permits routes to cross between layers and enforces distinct occupied vertices at each layer. [Fisher on Lagrangian relaxation](https://pubsonline.informs.org/doi/10.1287/mnsc.27.1.1) · [Lam et al. on path pricing](https://ed-lam.com/papers/bcpmapf2022.pdf) · [Frozen composition cases](../evidence/ring-vertex-prices/README.md)

Lean and NanoDa check the price-deduction inequality for every typed collision-free path family with a valid bound on its priced cost. The JavaScript receipt checks the serialized price and witness bindings and recomputes the numeric bound. [Acceptance receipt](../evidence/ring-vertex-prices/kernel-vertex-price-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-vertex-prices'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_vertex_price_discount_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_vertex_price_discount_lower_bound -Packet $packet
```

## Find vertex prices

```text
node tools/ring-price-discovery.mjs [--max-price integer] <query.json> <witness.json>
```

The producer begins with a checked feasible witness and the unpriced lower bound. It proposes integer prices at interior vertices, bounded by the initial gap by default. An explicit cap limits each search coordinate. Price ranges, the round budget, and solver availability limit the returned search result.

For any tested prices, the shortest-path predecessors and the chosen cyclic deletion set recover a family attaining the relaxed priced cost. The paths satisfy the terminals and the changed-triple conditions. They may collide. Each relaxed family gives an affine upper bound on the price-dependent lower bound. Its constant is the original route cost, and its slope at each price is the number of visits minus one. The producer asks Z3 whether a target bound can satisfy every accumulated affine constraint. A proposed price is then checked by the independent vertex-price verifier. A matching lower bound and witness close the original optimum.

The report contains `price_packet` as an exact JSON string and `verification` as the checked receipt. Pass those price bytes to `--vertex-prices` for standalone replay. The search trace separately records priced relaxed families and solver results. Solver failures leave the best independently checked interval. The reported search ceiling concerns the bounded price search. [Frozen search, standalone replay, and capped control](../evidence/ring-price-discovery/README.md)

## Certify a price ceiling

```text
node tools/ring-price-ceiling.mjs <query.json> <mixture.json>
```

A packet with schema version `truth-harness.layered-routing-price-ceiling.v0` binds `query_sha256` and up to 16 `families`. Each family supplies a positive decimal integer `weight` and one path per label. Replay checks the endpoints and original arc costs for every path. Each family must hit all changed triples, which is equivalent to the ordinary-only labels retaining the same cyclic order. Overlaps within a family are allowed. At every arrival vertex the weighted occupancy must be at most the total weight.

At any nonnegative prices the relaxed minimum is at most the adjusted cost of each checked family. Average those upper bounds using the packet weights. The averaged occupancy condition makes the net price term nonpositive. The original weighted mean cost therefore caps the lower bound obtainable with any admissible price packet. The receipt reports the exact numerator and denominator and rounds the mean down for integer price bounds. An independent feasible witness or complete frontier checks the cost of collision-free routes. [Frozen counterexample and controls](../evidence/ring-price-ceiling/README.md)

Lean and NanoDa check the weighted-sum inequality under the occupancy and per-family premises. The executable validates the premises for supplied families and checks the exact arithmetic. [Acceptance receipt](../evidence/ring-price-ceiling/kernel-mixture-ceiling-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-price-mixture'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_price_mixture_ceiling -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_price_mixture_ceiling -Packet $packet
```

## Split on vertex visits

```text
node tools/cyclic-order-routing-bound.mjs --vertex-splits tree.json query.json witness.json
```

Use schema version `truth-harness.layered-routing-vertex-splits.v0`, the query's `query_sha256`, and a `tree` array in preorder. A split is `[interiorLayer, position, label]` followed by its visit and avoid subtrees in that order. A leaf is `null`. The checker accepts up to 127 nodes and at most eight splits on a root-to-leaf path. A one-leaf tree recovers the whole-route bound.

The visit subtree assigns that arrival position to the named label and excludes every other label from it. The avoid subtree excludes it from the named label. All inherited constraints apply at each leaf. Each feasible disjoint path family reaches a leaf whose relaxed bound is no greater than its cost. The checker computes the minimum among finite leaves and concludes infeasibility if all leaves are infeasible. Add `--vertex-prices prices.json` to apply the same verified price vector in each leaf. The optional witness uses original costs and is checked on the original query. [Frozen cases, frontier comparisons, and controls](../evidence/ring-vertex-splits/README.md)

The typed theorem establishes the tree composition rule for layer-wise injective positions. It assumes sound leaf bounds. Exact replay computes the leaf values and validates the serialized tree and witness. [Acceptance receipt](../evidence/ring-vertex-splits/kernel-vertex-split-receipt.json)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-vertex-split-tree'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_vertex_split_tree_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_vertex_split_tree_lower_bound -Packet $packet
```

## Compose bounds at forced separators

The `--vertex-splits` input also accepts `truth-harness.layered-routing-segmented-splits.v0`. Supply `query_sha256`, a strictly increasing array of interior `cuts`, and one preorder tree in `trees` per segment. A tree's layers are local to its segment. It may be a single `null` leaf. The 127-node packet limit applies across all trees.

The checker computes forward reachability from each source and backward reachability from its paired target on the original graph. Each named cut must give every label exactly one position in the intersection, and the positions must be distinct. The verifier slices at those positions and sums the finite segment bounds. If any slice proves infeasible, the original query is infeasible. Optional prices at a cut belong to the segment arriving there. The feasibility witness is checked on the full graph at original costs. [Measured comparison and ambiguous-cut control](../evidence/ring-segments/README.md)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-forced-separator'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_forced_separator_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_forced_separator_lower_bound -Packet $packet
```

## Compose bounds at ambiguous separators

The `--vertex-splits` input accepts `truth-harness.layered-routing-separator-table.v0` with `query_sha256`, increasing interior `cuts`, and one array in `matrices` per segment. Replay builds each interface from the distinct labeled tuples allowed by endpoint reachability. Its tuples are in lexicographic order. The source and target ends each have one tuple. Supply one segment-local split tree per source and destination tuple pair in row-major order. A single `null` leaf computes the whole-route bound for that pair. The packet shares a 127-node budget across all trees.

Every feasible family follows a chain of represented interface tuples. Its slice costs are at least the corresponding matrix entries. The verifier takes the minimum of the signed entry sums over compatible chains. If no chain remains, it certifies infeasibility. Price and witness handling use the same rules as forced separators. The receipt counts the tuples enumerated only at interior cuts, the table entries checked, the reachability scans, and the leaf arc relaxations. [Frozen incompatible minima and signed controls](../evidence/ring-separator-tables/README.md)

```powershell
$ring = 'docs/examples/lean-ring-order'
$packet = '.truth-harness/proofs/ring-interface-table'
./tools/lean-export-proof.ps1 -Challenge "$ring/Challenge.lean" -Solution "$ring/Solution.lean" -Theorem ring_interface_table_lower_bound -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$ring/Challenge.lean" -Theorem ring_interface_table_lower_bound -Packet $packet
```
