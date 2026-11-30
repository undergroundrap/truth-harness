# Erik deNeve’s G440

Erik deNeve reports a faithful 440-vertex unit-distance graph with chromatic number five. This predates the donor-extension run on the Pegg–Filho edits. A smaller size record now needs at most 439 vertices. [Author’s pinned release](https://github.com/numbersandcode/440-Vertex-Hadwiger-Nelson-5-Chromatic-Graph/tree/7905e11454634fe148e229e5f3a0ec4c0ee456e9) · [MathWorld summary](https://mathworld.wolfram.com/deNeveGraphs.html)

Truth Harness reused its exact cyclotomic arithmetic on all 96,580 point pairs. It reconstructed 2,099 unit edges, accepted the author’s five-coloring and rejected a witness with a monochromatic edge. The checker regenerated the author’s raw 8,839-clause four-color DIMACS byte for byte. Its last three clauses assign different colors to three vertices that the geometry check confirms form a triangle. Any proper four-coloring can permute its palette to make those assignments. [Offline receipt](replay.json)

The author reports that `cake_lpr` accepted all 3,207 cube refutations and a proof that the cubes cover the formula. The pinned release contains the certificate report, coordinates and formula. The author's cube list and proof artifacts were unavailable in the public release. [Author’s certificate report](https://github.com/numbersandcode/440-Vertex-Hadwiger-Nelson-5-Chromatic-Graph/blob/7905e11454634fe148e229e5f3a0ec4c0ee456e9/CERTIFICATE.txt)

## Independent certificate attempt

For each of the 456 graph triangles and each pair of palette colors, the generator proves that at least one of those two colors occurs. If neither occurs, choosing either remaining color at the first vertex forces the other two vertices to share a color across their edge. Two reverse unit propagation (RUP) additions exclude those choices and a third uses the first vertex’s color clause to close the implication. The pinned LSR checker accepts all 8,208 additions from the original 8,839 clauses. A separate parser binds the live clauses, in order, to the strengthened formula and rejects a changed clause. [Frozen protocol](certificate-plan.json) · [Checked inputs](certificate-inputs.json) · [Structure receipt](certificate-structure.json)

The independent partition splits on variable 1076, then on 105 in its positive child and 123 in its negative child. The LSR checker refutes the four clauses that negate the four cubes. Removing the last negated cube leaves a satisfying assignment and the checker rejects the coverage proof. Lean and NanoDa also check the exact cube list and the theorem that refutations of all four leaf formulas imply a refutation of their common formula. The conditional theorem requires refutations of the leaves to derive the lower bound. [Dual-kernel receipt](coverage-receipt.json) · [Export](coverage-solution.ndjson.gz)

| Arm | Solver wall seconds | Independently checked result |
| --- | ---: | --- |
| Original | 900 | Unresolved after watchdog |
| Strengthened | 900 | Unresolved after watchdog |
| `1076 ∧ 105` | 119 | Refuted |
| `1076 ∧ ¬105` | 118 | Refuted |
| `¬1076 ∧ 123` | 900 | Unresolved after watchdog |
| `¬1076 ∧ ¬123` | 900 | Unresolved after watchdog |

Both checked refutations belong to the positive side of the root split. Literal 1076 chooses a second color for vertex 268, whose anchor already selects color 1 in zero-based numbering. The original Boolean formula permits multicolor assignments, so the split spent two leaves ruling out a choice a proper coloring can avoid. The negative side remains unresolved. The original and strengthened direct runs both ended at the watchdog before a verdict. The timings and proof digests are public, and the large raw traces are retained locally. [Pre-run freeze](https://github.com/undergroundrap/truth-harness/commit/83844fbdbefdb85bacc131efe25dffd3f6b7e918) · [Attempt and replay records](certificate-attempts.json)

A future partition can normalize to exactly one color per vertex, with the same anchors, before choosing an unanchored vertex to branch on. Selecting one true color per vertex from any satisfying assignment preserves proper coloring and can retain the anchored colors. That supports a split on actual coloring choices after the equivalence is bound to the chosen CNFs. [Existing palette normalization](../normalization.md)

## Offline replay

Fetch the author’s inputs with LF bytes and prepare the [pinned Node image](../../sorting-network/raw-sat/README.md#offline-replay). Run the replay with the source trees mounted read-only.

```powershell
$repo = (Get-Location).Path
$author = '.truth-harness/G440-upstream'
git -c core.autocrlf=false clone https://github.com/numbersandcode/440-Vertex-Hadwiger-Nelson-5-Chromatic-Graph.git $author
git -C $author -c core.autocrlf=false switch --detach 7905e11454634fe148e229e5f3a0ec4c0ee456e9
$inputs = (Resolve-Path $author).Path
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --cpus 1 --memory 1g --pids-limit 64 --mount "type=bind,src=$repo,dst=/source,readonly" --mount "type=bind,src=$inputs,dst=/external,readonly" --entrypoint node truth-harness:sorting-solver /source/evidence/graph-coloring/g440/verify.mjs /external
```

Use the [pinned CaDiCaL and LSR binaries and C++ image](../g449/README.md#offline-replay) for the certificate work. Mount the author checkout at `/external`, this repository at `/source`, the binaries at `/tools` and an empty writable directory at `/input`. Run these commands in offline Docker.

```bash
set -euo pipefail
g=/source/evidence/graph-coloring/g440
python3 -B "$g/prepare-certificate.py" /external/G440_k4.cnf /input \
  | cmp - "$g/certificate-inputs.json"
bash "$g/check-certificate-structure.sh" /input /tools/lsr-check \
  | cmp - "$g/certificate-structure.json"
```

Next mount `/input` read-only and use a fresh writable `/out` for each arm. Use one CPU, 1 GiB of memory and 64 PIDs. The driver sets the 900-second solver watchdog and 6 GiB proof limit. Replay runs independently with a read-only output mount, 2.5 GiB of memory and the 600-second checker watchdog.

```bash
bash "$g/run-certificate-arm.sh" "$arm"
python3 -B "$g/replay-certificate-arm.py" /input /out /tools/lsr-check "$arm"
```

For the kernel replay, generate `challenge.lean` into a fresh directory using `node "$g/coverage-sources.mjs" /out` in the offline Node image. Copy the coverage receipt to a fresh packet as `receipt.json` and decompress the supplied export there as `solution.ndjson`. Then run `tools/lean-export-proof.ps1 -Replay` with that packet, the generated challenge and `-Theorem g440_cube_coverage` in the [pinned export gate](../README.md#offline-replay).
