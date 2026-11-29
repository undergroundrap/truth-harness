# Lean Proof Lane

Truth Harness has a standalone export-based checker for submitted proofs.
The existing `truth-harness proof check` command continues to provide
compilation diagnostics and records them as `unverified`.

## Check and replay a submitted proof

Use a local Linux-container Docker engine and PowerShell 7.4 or later. The
first build provisions the pinned Lean 4.36.0 image. The proof commands run
offline. This example checks the adjacent-position inequality used in
[Ring with Vacancies](../evidence/cyclic-order-routing/README.md).

```powershell
docker build --platform linux/amd64 --target export-admission -f tools/lean-prefix-check.Dockerfile -t truth-harness:lean-export-admission .
$example = 'docs/examples/lean-export-proof'
$packet = '.truth-harness/proofs/adjacent-lift'
./tools/lean-export-proof.ps1 -Challenge "$example/Challenge.lean" -Solution "$example/Solution.lean" -Theorem preserves_adjacent_lift -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$example/Challenge.lean" -Theorem preserves_adjacent_lift -Packet $packet
```

Choose a new packet directory on the first run. Supply a trusted challenge
file with a named theorem and a proof placeholder. The challenge statement
and its imported definitions determine the meaning of an accepted verdict.
The solution supplies the named theorem and its proof. Each input is one
Lean source file and can import modules bundled with the pinned Lean image.

Challenge and solution compilation each run in a disposable non-root
container. Each sees only its own read-only source and private scratch space.
A third container receives both NDJSON exports and uses Lean's
[upstream statement comparison and axiom audit](https://github.com/leanprover/lean4/blob/v4.36.0/src/lake/Lake/CLI/Check.lean#L437-L497).
The Lean and NanoDa kernels each check the solution export in a separate
container. All stages disable networking, use read-only image filesystems,
drop capabilities, and enforce time, memory, process, and output limits.
The runner trusts the local daemon and the image you built from the pinned
Dockerfile. Use the optional `-Docker` parameter if the executable is outside
your PATH.

An accepted packet contains the solution export and a receipt that binds
the image, theorem, trusted challenge, and export digests. Replay takes the
trusted challenge again and checks both kernels afresh against the same
export. Proof trust attaches to that export and formal statement. The
submitted source digest records build provenance. The standalone packet
uses `truth-harness.lean-export-proof.v0`.

The concrete signed-routing example checks a generated theorem against the
exact canonical graph and witness texts. Its proof verifies both encoded
inputs and closes the optimum with typed paths and vertex potentials.
[Concrete DAG inputs and dual-kernel replay](../evidence/disjoint-dag-kernel-input/README.md)

The same proof lane checks canonical three-route graph and witness bytes with
commodity masks and multiple vertex prices. Verifying the serialization in
fragments admits the 57-vertex holdout under the existing memory limit.
[Masked graph and witness replay](../evidence/three-route-kernel-bound/README.md)

Run the acceptance suite with `./tools/lean-export-proof.test.ps1` after
building the image. It checks the CS lemma, offline replay, statement and
helper changes, an unfinished dependency, a generated native axiom,
filesystem and network canaries, and corrupted exports.

## Independent Checker Pilot

The bundled `prefix_range_sum` theorem states that, for an integer list and
indices `lo <= hi`, the sum of the first `hi` entries minus the sum of the
first `lo` entries equals the sum of the half-open slice `[lo, hi)`. Lean's
list functions clamp indices past the end. The theorem does not address
machine integers, implementation equivalence, or performance.

With a local Docker daemon and builder, build the optional Linux x86-64
image (network needed once for the
checksum-pinned Lean 4.36.0 toolchain, about 608 MB of download before
extraction). It does not install Mathlib or replace the legacy Lean image.

```sh
docker build --platform linux/amd64 -f tools/lean-prefix-check.Dockerfile -t truth-harness:lean-prefix-check .
docker run --pull=never --rm --init --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 1g --memory-swap 1g --tmpfs /tmp:rw,nosuid,nodev,size=128m truth-harness:lean-prefix-check --self-test
```

The 1 GiB cap gives Lean's build and export processes room without using swap.
`--self-test` checks the intended theorem and requires the comparator to reject
a different statement with the same name and an unfinished proof of the right
statement. Omit the flag to check just the intended theorem. Re-run the image
for fresh evidence. Each run builds and exports the fixed fixture from scratch
and prints one `truth-harness.lean-prefix-check.v0` JSON receipt. It includes
SHA-256 identities of the challenge, solution, Lake project and comparator
configuration. Failures caught by the verifier emit `unverified` and exit
nonzero. Docker startup failures can exit before emitting a receipt.

The [Lean comparator](https://lean-lang.org/doc/reference/latest/ValidatingProofs/)
compares the solution export to the separately authored `Challenge.lean`,
permits only Lean's three standard axioms (`propext`, `Quot.sound`, and
`Classical.choice`), and requires both Lean's kernel and NanoDa to accept.
The challenge's placeholder is never used as the proof. The only source
compiled by this pilot is the reviewed fixture packaged in the image.
It takes no source paths, workspace mounts, third-party exports, or agent
submissions. Run the command above without host mounts. Its offline,
non-root, read-only settings are required launch conditions, not properties
attested by the receipt. This pilot does not use Comparator's inner Bubblewrap
sandbox and must not be used to compile untrusted code.

The receipt covers this formal theorem only. It is not a
`truth-harness.proof-check.v0` artifact, does not enable the general proof
adapter, and cannot close unrelated gates. Generic compilation stays
`unverified`.

Use the [local proof dependency catalog](PROOF_DEPENDENCIES.md) to find a
candidate by theorem name and resolve which saved artifacts to replay first.
Lookup is read-only and does not promote evidence to `proved`.

The same image supports the [BFS certificate soundness pilot](BFS_CERTIFICATE.md#lean-soundness-theorem)
with `--bfs` (use `--bfs --self-test` for the negative controls). Its theorem
is separate from the JavaScript certificate checker. It does not change the
prefix proof's invocation or receipt format.

## Split-export Docker compatibility

On November 29, 2026, separate non-root Linux containers compiled and
exported the reviewed prefix-range fixtures with the pinned Lean 4.36.0
toolchain. The exported theorem, permitted axioms, and primitive declarations
matched the [export roots used by this Comparator version](https://github.com/leanprover/lean4/blob/v4.36.0/src/lake/Lake/CLI/Check.lean#L437-L497).
The SHA-256 digests below matched on both sides of the transfer.

| Reviewed fixture export | SHA-256 |
| --- | --- |
| Challenge | `bd3176a5e27d8b47328ffde83ddf79480df15f5ab23fda146dd4a07dd92a2ae3` |
| Solution | `98b342e71d000e11bbaaf3aa19879830a0fa02903611c55e64be82f350eef722` |

A fresh container received the two exports and a trusted Comparator
configuration read-only. With `--challenge-from-export` and
`--solution-from-export`, Comparator reached the NanoDa and Lean kernel
launches. Bubblewrap reported `No permissions to create new namespace`
for both, and Comparator exited 1. Both kernels returned 0 when invoked
individually on the reviewed solution export in separate hardened containers.
The standalone export checker above uses a separate container for each
verification step and runs with the same Docker restrictions.

To check the namespace prerequisite on Docker Desktop before provisioning
the proof toolchain, run this from PowerShell:

```powershell
@'
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bubblewrap && rm -rf /var/lib/apt/lists/*
USER node
'@ | docker build -t truth-harness:bwrap-probe -
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 256m --cpus 1 truth-harness:bwrap-probe bwrap --unshare-user --ro-bind / / -- /usr/bin/true
```

An admission run needs statement matching, axiom auditing, and both kernel
verdicts within a verified isolation boundary. Compiler and exporter output
is untrusted data. The verdict attaches to the accepted export and exact
trusted statement, with submitted source recorded as build provenance.

## Why Lean Belongs Here

Truth Harness should use mature engines instead of pretending one AI model can be the engine. Lean is the right kind of dependency because it supplies a hard boundary that chat models, CAS output, notebooks, and simulations do not provide: a small-kernel proof checker with replayable source artifacts.

The product rule is simple:

- Lean provides source compilation and repair diagnostics.
- CAS tools can support exact computation or independent cross-checks.
- SMT solvers can support encoded constraint checks.
- notebooks, simulations, and plots can support reproducible evidence.
- AI agents can translate, critique, search, and repair, but they do not certify truth.

This keeps Lean from becoming bloat. Users should not need to write Lean for every calculation. Lean enters when a claim deserves formal proof.

## Current Local Workflow

Inspect a project layout without executing Lean, Lake, or any network command:

```bash
truth-harness proof project .
truth-harness proof project . --json
truth-harness proof project docs/examples/lean-fixture --json
```

The project inspection now includes a static formalization inventory and proof-safety scan over sampled `.lean` files. It counts and samples `theorem`, `lemma`, `example`, and `def` declarations so a human or agent can see the exact Lean targets in the folder before asking a model to repair or extend them. It also records SHA-256 file identities for inspected Lean project files, so reports and agents can cite the exact local source revision they inspected. It also reports file/line markers for `sorry`, `admit`, Lean metavariable holes such as `?_` or `?goal`, local `axiom`, and local `constant` declarations because those markers block `proved` trust in Truth Harness. Comments and string literals are ignored. Each marker includes a deterministic repair target id, source SHA-256, declaration signature SHA-256 when available, and after-edit proof-check command. This scan still does not run Lean and does not prove or disprove any theorem; it tells an agent which formal target and proof hole or local assumption should be fixed before a proof-check record can responsibly support `proved`. Workspace review and `workspace run-next` prioritize those blockers before generic proof work, so an autonomous agent reopening a project attacks the concrete Lean hole first instead of inventing unrelated progress.

When a verifier route already has an open formal-proof obligation with a placeholder source such as `<workspace-local.lean>`, workspace review may use the declaration inventory to turn that placeholder into a concrete scoped command. The handoff also records the selected declaration id, signature SHA-256, and source-file SHA-256 so the agent knows the exact formal target it is trying to close:

```bash
truth-harness proof check Proofs/Example.lean --declaration theorem_name --write --route <route_id> --obligation <obl_id> --statement <statement> --statement-hash <hash>
```

That is only a planner convenience. It does not mean the declaration is semantically equivalent to the informal claim, and it does not mint `proved`. The command must still write an accepted proof-check record, and route closure still requires the exact route, obligation, and statement boundary to match.

Check one concrete Lean source file:

```bash
truth-harness proof check docs/examples/trivial.lean --write
truth-harness proof check docs/examples/lean-fixture/TruthHarnessFixture/Trivial.lean --fail-on-unproved
truth-harness proof list
```

When a proof-check is meant to close a verifier-route formal-proof obligation, scope it to the exact route and obligation:

```bash
truth-harness proof check <workspace-local.lean> --write --route <route_id> --obligation <obl_id>
```

An accepted proof-check without this route scope is still a useful proof artifact, but it does not automatically satisfy an unrelated route obligation.

New proof-check records also try to parse the checked source and record the selected declaration identity when possible: declaration id, kind, name, file location, signature, signature SHA-256, and source SHA-256. If `--declaration <name>` is supplied but the local parser cannot find that declaration, the proof-check record keeps the whole-file Lean result but adds a warning for declaration-scoped reviewers. This metadata helps humans and agents audit which theorem or lemma was intended; it is not a substitute for the route scope and statement boundary checks required to close a formal-proof obligation.

When a route obligation already has a rejected or errored scoped proof attempt, workspace review records the source file hash, source status, and, when available, the exact declaration id/signature metadata in the handoff packet and nested `proofAttempt.declaration`. If the source is unchanged, `workspace run-next --execute-local` will not rerun the same proof check. If the source changed, the handoff says so and the next proof check can create fresh evidence. Edit the same Lean source first, then rerun the scoped proof check so the workspace gains a genuinely new artifact instead of duplicate failed evidence.

Create a visual evidence view from the saved proof-check record:

```bash
truth-harness proof visual <proof_check_id>
truth-harness visual list
truth-harness visual show <visual_id>
```

The visual artifact is useful for review, teaching, and reports. It is not the proof object. The `truth-harness.proof-check.v0` JSON record remains authoritative.

## Readiness Boundary

`truth-harness proof project` is a local file inspection. It looks for:

- `lean-toolchain`
- `lakefile.lean` or `lakefile.toml`
- `lake-manifest.json`
- `.lean` files
- likely mathlib references
- declaration inventory for `theorem`, `lemma`, `example`, and `def`

It does not run Lean. It does not run Lake. It does not fetch dependencies. It does not prove any claim. It exists so humans and agents can tell whether a folder is structured enough for reproducible proof work before they try to prove anything.

It also reports unfinished proof markers:

- `sorry`
- `admit`
- Lean metavariable holes such as `?_` or `?goal`
- local `axiom`
- local `constant`

These are not syntax errors by themselves. They are trust-boundary markers. If the scan finds them, the next agent action should be to remove, replace, or formally justify the marker before trying to close a proof obligation.

For markers inside a declaration, the inspection also records the enclosing declaration id, signature SHA-256, source SHA-256, and a `repairTarget` object. Workspace review and saved `workspace run-next` handoffs preserve that object as `proofRepairTarget`, including the source hash and after-edit command. That lets a reviewer or autonomous agent target the exact theorem, lemma, example, or def that contains the unfinished proof marker instead of treating the file as an undifferentiated blob. The repair target is not evidence; it is a local plan for editing the source, rerunning the proof-safety scan, and only then writing an accepted proof-check record.

## Pinned Environment Path

For serious mathlib work, the target environment should be:

1. A workspace-local Lean/Lake project.
2. A pinned `lean-toolchain`.
3. A reviewed `lakefile.lean` or `lakefile.toml`.
4. A reviewed `lake-manifest.json` for dependency revisions.
5. A Docker image or dev container that installs exactly that toolchain.
6. Proof checks that write `.truth-harness/proofs/*.json`, scoped to route obligations when they are meant to close verifier-route gates.
7. Proof-check records that preserve declaration id, signature SHA-256, source SHA-256, and route/statement scope for reviewer-critical theorem targets.
8. A clean proof-safety scan for the checked source: no `sorry`, `admit`, Lean metavariable holes, local `axiom`, or local `constant` markers in the proof artifact.
9. Visuals and reports generated from proof-check records, not from model claims.

Lean should not be bundled into the default image until the project has a pinned proof-lane environment. The current Docker image keeps Maxima, Z3, and cvc5 ready for CAS/SMT work; Lean remains opt-in until the proof project layout is chosen.

The repository includes a small pinned fixture at `docs/examples/lean-fixture`:

- `lean-toolchain`: `leanprover/lean4:v4.12.0`
- `lakefile.lean`: minimal ASCII Lake package metadata
- `TruthHarnessFixture/Trivial.lean`: accepted smoke theorems for implication, conjunction, equality reflexivity, and basic Nat identities

Run the local script when Lean is installed:

```bash
npm run proof:lean-fixture
```

The repository also includes a reusable core-Lean theorem template at `docs/examples/lean-theorem-template`:

- `lean-toolchain`: `leanprover/lean4:v4.12.0`
- `lakefile.lean`: minimal Lake package metadata for `TruthHarnessTemplate.Basics`
- `TruthHarnessTemplate/Basics.lean`: accepted theorem shapes for implication, conjunction, existential witnesses, equality symmetry, and basic Nat identities
- `TruthHarnessTemplate/NewTheorem.lean.template`: a starter file agents can copy when a new formal target is needed

The starter file is deliberately named `.lean.template`, not `.lean`, so project inspection ignores it until an agent or human copies it into concrete source. It is not evidence. It becomes relevant only after a real `.lean` file exists, the proof-safety scan is clean, and an accepted `truth-harness.proof-check.v0` record is written.

Run the local template check when Lean is installed:

```bash
npm run proof:theorem-template
```

The repository also includes the first mathlib-backed scaffold at
`docs/examples/lean-mathlib-template`:

- `lean-toolchain`: `leanprover/lean4:v4.12.0`
- `lakefile.lean`: declares the `mathlib4` `v4.12.0` dependency
- `TruthHarnessMathlib/Algebra.lean`: finite-set and Nat algebra theorem targets
- `theorem-corpus.json`: schema-validated family metadata whose declaration
  names must resolve to scanned Lean source declarations

This scaffold is intentionally inspect-only until a reviewed `lake-manifest.json`
and no-runtime-network Docker proof check exist. Use this command to inspect the
layout and declaration coverage without fetching dependencies:

```bash
npm run proof:mathlib-template
```

The corpus can also seed validation-plan proof gates for every template-ready
mathlib declaration. This does not run Lean, fetch dependencies, or claim proof;
it writes a linked research session plus one validation plan per declaration so
`workspace run-next` starts from the highest-value formal proof blocker instead
of generic next steps:

```bash
npm run proof:mathlib-template:plan
truth-harness validation mathlib-plan docs/examples/lean-mathlib-template --json
truth-harness workspace run-next . --json
```

Each generated proof gate records the theorem-family id, declaration name,
source file, theorem-corpus artifact, and research-session ref. Review and
run-next turn those gates into concrete scoped commands such as:

```bash
truth-harness proof check <source.lean> --project <lean-project> --declaration <decl> --statement <claim> --write
```

A seeded plan records an agenda. To compile a mathlib source with its pinned
dependencies and retain diagnostics, use the Lake project:

```bash
truth-harness proof check docs/examples/lean-mathlib-template/TruthHarnessMathlib/Algebra.lean --project docs/examples/lean-mathlib-template --write
```

For offline compilation, use the opt-in Docker target with its committed
`lake-manifest.json`:

```bash
npm run docker:mathlib-template
```

The image build caches mathlib dependencies. The offline service compiles the
algebra example. Strict commands that require `proved` (such as
`proof:mathlib-template:check` and `docker:mathlib-template:write`) exit
nonzero until independent proof admission is available.

Run the Docker profile when you want the proof lane checked in a reproducible image:

```bash
docker compose build lean-proof
docker compose run --rm lean-proof
```

The Docker profile pins Lean 4.12. Its build tests compilation and
diagnostic-only proof admission. The offline Compose service reports compiler
availability and the current proof-admission capability.

## Agent Use

Claude, Codex, and other agents should use Lean through a narrow loop:

1. Restate the informal claim as a proposed formal statement.
2. Save the `.lean` artifact locally.
3. Run `truth-harness proof check <file> --write`.
4. Preserve the compiler result and any errors as unverified diagnostics.
5. Keep the formal gate open until a claim-bound independent check exists.
6. Generate a visual from the saved compilation record when useful for review.

When a rejected or errored proof-check record is scoped to a route id and obligation id, workspace review can reuse it as the next repair target. The next handoff points back to the same Lean file, declaration, route, obligation, statement, and statement hash so the agent repairs the actual failed artifact instead of starting a disconnected proof attempt. It also records a structured `proofAttempt` object and a `Lean proof repair artifact` evidence slot with the exact route/obligation attach target. Listed proof-check summaries include a bounded Lean stderr/stdout diagnostic preview when available; this is only a repair hint and does not prove or refute the scoped claim.

When a proof-check record contains declaration metadata, agents should preserve that target across repair attempts. If the target declaration id or signature hash changes, treat it as a new proof target and explain why the route or validation gate still matches the intended claim.

If several rejected or errored proof-check records target the same route obligation, workspace review and saved `workspace run-next` handoffs include a bounded `proofAttemptHistory` array, newest first. Agents should read that history before editing so they do not repeat an earlier failed proof strategy. The latest attempt still determines the immediate repair command and source-change preflight; the history is context for repair, not evidence that upgrades trust.

Agents may propose proof repairs, but they should not describe a claim as proved unless the accepted proof-check record exists and the formal statement matches the intended claim.

## Proof Repair Fixture

Use the repair fixture when you want to rehearse the full proof-repair loop end to end:

```bash
npm run build
npm run proof:repair-fixture
```

Use the pinned no-runtime-network Lean image when you want the same repair loop to close with real Lean instead of a host-local installation:

```bash
npm run docker:proof-repair
```

The Docker command uses `--fail-on-open`; it is meant for reviewer evidence and must not pass unless the scoped route obligation closes.

`npm run audit:release` inspects the saved fixture workspace at `docs/examples/lean-repair-fixture` as `lean-proof-repair-gate`. The check passes only when it finds an accepted scoped Lean proof-check record and the matching verifier-route obligation is satisfied by that proof evidence. If the fixture is missing, stale, or open, the audit keeps it as a warning and reports `npm run docker:proof-repair` as the refresh command.

This creates `docs/examples/lean-repair-fixture` as a local Truth Harness workspace, writes a tiny Lean theorem, records an intentionally rejected scoped proof attempt, asks `workspace run-next` for the repair handoff, rewrites the same Lean source to a valid proof, and then tries to close the exact route obligation with the accepted proof-check record.

The fixture is intentionally narrow:

- if Lean is installed and accepts the repaired source, the route obligation is satisfied by a scoped `truth-harness.proof-check.v0` record with `trust: proved`;
- if Lean is missing or rejects the repaired source, the fixture remains useful as a repair handoff, but the route obligation stays open;
- the accepted proof covers only the formal statement in the fixture, not any surrounding informal, scientific, medical, patent, or safety claim.

Agents should use this as a regression rehearsal before trusting autonomous proof-repair behavior in a hard-problem workspace. It proves that the handoff loop can preserve route id, obligation id, statement hash, source hash, diagnostics, and accepted proof evidence without inventing a disconnected proof attempt.

## Research Direction

The next proof-lane milestones are:

- a reviewed `lake-manifest.json` for `docs/examples/lean-mathlib-template` plus passing `npm run docker:mathlib-template:write` evidence,
- template promotion from the schema-validated and declaration-covered core-Lean theorem corpus to pinned mathlib-backed theorem families,
- proof project fixtures for regression tests,
- route obligations that point to specific formal statements,
- richer proof-attempt history and repair diagnostics across rejected attempts,
- richer proof-tree visuals generated from structured Lean/LSP output when available,
- model-context packets that send only the selected formal statement and proof error to a hosted model for critique.

The long-term goal is not to make everyone a Lean expert. The goal is to let humans and agents move from informal math toward formal proof when the claim deserves that level of trust.
