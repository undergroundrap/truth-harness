# Sorting-network output-set replay

The offline adapter verifies a saved certificate on four to six labeled
wires for the pinned comparator-count budget. Every comparator connects two
distinct wires, puts the minimum on the lower index, and puts the maximum on
the higher index. Comparator sequences may repeat pairs.

A state is the set of outputs over all binary inputs. State bit `x` denotes
word `x`, where wire `i` is word bit `i`. The seed is the full set of words.
The successor for one comparator takes the union of the scalar images of
every member. Two prefixes that reach the same set have identical
extensions. The checker derives all comparator pairs from the wire count.
It checks exact equality with the submitted next layer across all pairs.
This applies no symmetry reduction and drops only identical states.

A sorted set has exactly one binary word of each weight. Every comparator
preserves weight, so a network sorts every binary input exactly when its
output set is this sorted set. The checker excludes that set at every
certified lower depth. A separate scalar run checks the upper witness on
every binary input. If a network produced an inversion over any total
order, thresholding at the larger value would produce a binary inversion.
Thresholding commutes with min and max, so the binary check suffices.

Each `layer-DD.bin` stores strictly increasing nonzero masks in fixed-width
little-endian words. A row binds its layer depth, wire count, and encoding.
Its witness gives the state count and SHA-256 of the file. Successor
equality is checked from the decoded masks.

```sh
python3 -B tools/bounded-minimum/closure_sorting.py \
  --scope "$PACKET/scope.json" --scope-sha256 "$REVIEWED_SCOPE_SHA256" \
  --certificate "$PACKET/certificate.json"
```

The reviewer supplies the scope digest independently. A complete replay
prints `VERIFIED` and the certified interval with exit 0. An absent row,
null witness, or missing layer gives `INCONCLUSIVE` with exit 3 when no
counterexample was established. A malformed or contradictory evidence row
gives `REJECTED` with exit 1. A replayed sorting counterexample gives
`COUNTEREXAMPLE` with exit 2.

The shared row matcher checks IDs and exact terms. Sorting uses its
missing-row option. The sign and SHA-256 Choice CLI behavior and certificate
formats stay as documented in [Bounded minimum certificate review](BOUNDED_MINIMUM_CERTIFICATES.md).
Sorting replay relies on the scope, the output-set recurrence and zero-one
argument, and the Python checker and runtime.

## Four-wire Lean reference

From the repository root, run this in PowerShell with Docker in Linux-container mode.

```powershell
pwsh -NoProfile -File ./docs/examples/lean-sorting-closure/Replay.ps1
```

The default runs the pinned four-wire Lean lower bound and the shipped
executable checker for the five-comparator witness. Add `-Controls` to also
exercise three negative cases. The omitted-successor packet reseals depth 1
after removing `0xdddd` and fails the Lean successor check. The shorter
certificate proves coverage through budget 3, then fails both the scope and
Lean coverage checks for budget 4. The extra-axiom module compiles and is
rejected by the proof dependency allowlist.

Replay uses cached images with a read-only checkout and networking disabled.
The reviewed Linux x86-64 Lean 4.36.0 image is
`sha256:9bfd63f955129abaf2e7b9ec7e93e5574b00555ef3a46379853c6bee424c45af`.
The Lean commit is `611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9`.
If the local Lean image is unavailable, the one-time setup is
`docker build --target toolchain -f tools/lean-prefix-check.Dockerfile -t truth-harness:closure-toolchain .`
followed by replay with `-LeanImage truth-harness:closure-toolchain`.
Cache the shipped checker image
`python@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3`
before replay.

[The generic theorem](examples/lean-sorting-closure/Closure.lean) deduces that
every legal walk within the budget misses the goal when the initial state is
covered, each required layer contains every legal successor, and all covered
layers exclude the goal. The reference instantiates it for every four-wire
network of length at most 4. Lean kernel reduction decodes the embedded
little-endian bytes, checks initial membership and goal exclusion, and
checks 336 successor obligations over all six comparator pairs. The sorting
lemmas show that a network sorting all natural-number inputs must make
every binary output nondecreasing. The lower-bound theorem uses
`propext`, `Classical.choice`, and `Quot.sound`. The shipped checker separately
returns `VERIFIED [5,5]` and tests the upper witness on all 16 binary inputs.

The file binding trusts the host JSON and digest verification, the generated
file paths and slice offsets, the Lean elaborator's file reads and byte-to-literal
conversion, and stable host files across reads. Preflight checks each file's
length, ordering, and digest before Lean reads it. The kernel proves the
lower bound for the resulting literals. These are the trust boundaries for
using the result with the saved packet.

| Pinned artifact | SHA-256 |
|---|---|
| Four-wire scope | `cca92010af8431768d1a14ccb76a83cf61d8ab56759f2347a7e8d2057448e1e2` |
| Four-wire certificate | `6f457a44cf163668d99f7cedc5358ad96cc0f748c6511f34020f0703a31d7f7f` |
| Generated Lean source | `592fc493a6090d4a271e3325afd738490b79408eb60908cb99cf6d1dd8d9f701` |
