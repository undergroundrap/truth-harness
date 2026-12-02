# Weighted closure in Lean

From the repository root, run the reference with Docker in Linux-container mode.

```powershell
pwsh -NoProfile -File ./docs/examples/lean-weighted-closure/Replay.ps1
```

The replay uses cached images, disables networking, and mounts the checkout
read-only. The Lean 4.36.0 image is
`sha256:9bfd63f955129abaf2e7b9ec7e93e5574b00555ef3a46379853c6bee424c45af`.
The Python image is
`python@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3`.
For one-time Lean image setup, build the pinned toolchain and pass
`-LeanImage truth-harness:closure-toolchain` to the replay command.

```sh
docker build --target toolchain -f tools/lean-prefix-check.Dockerfile -t truth-harness:closure-toolchain .
```

[The generic proof](Weighted.lean) excludes goals along any finite legal walk
whose natural-number cost fits the budget. The start has label 0. Given a
legal edge to `next` from an affordable current label, closure requires this
successor witness.

```lean
∃ successor, label next successor ∧ successor ≤ current + cost a
```

Induction carries a witnessed label at most the actual prefix cost. An
affordable full walk and nonnegative remaining costs make the next edge
affordable from that label.
The bound on its successor preserves the invariant. If every labelled state
excludes the goal, the final witnessed state does too.

[The three-state example](Toy.lean) passes at budget 2 with B at label 1 even
after a cost-2 arrival. At budget 3, omitting G fails successor coverage.
Including G preserves coverage and fails goal exclusion on the actual
cost-3 path. The axiom audit allows `propext`, `Classical.choice`, and
`Quot.sound`. The replay also compiles a control theorem with an extra axiom
and requires the audit to reject it.

[The one-byte Choice fixture](ChoiceOneByte.lean) checks the 20-byte seed
and 60-byte successor layer, decoded as five little-endian 32-bit masks per
state. The scope is the three modeled EAX swaps with EDX, ESI, and EDI
encoded as `92`, `96`, and `97`. Lean checks the exclusion through cost 1
within that alphabet. The unchanged Python prefix checker separately replays
the same fixture. The full Choice minimum and hardware execution are outside
this reference's scope.

File binding trusts [the pinned manifest](SHA256SUMS), SHA-256
and host/container I/O, the fixed layer paths and slice offsets, the Lean
elaborator's byte-to-literal conversion, and stable host files across reads.
Lean kernel-checks the resulting literals and their modeled transitions.
