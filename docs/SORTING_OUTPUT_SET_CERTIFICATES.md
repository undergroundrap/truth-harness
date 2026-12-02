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
