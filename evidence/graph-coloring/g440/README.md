# Erik deNeve’s G440

Erik deNeve reports a faithful 440-vertex unit-distance graph with chromatic number five. This predates the donor-extension run on the Pegg–Filho edits. A smaller size record now needs at most 439 vertices. [Author’s pinned release](https://github.com/numbersandcode/440-Vertex-Hadwiger-Nelson-5-Chromatic-Graph/tree/7905e11454634fe148e229e5f3a0ec4c0ee456e9) · [MathWorld summary](https://mathworld.wolfram.com/deNeveGraphs.html)

Truth Harness reused its exact cyclotomic arithmetic on all 96,580 point pairs. It reconstructed 2,099 unit edges, accepted the author’s five-coloring and rejected a witness with a monochromatic edge. The checker regenerated the author’s raw 8,839-clause four-color DIMACS byte for byte. Its last three clauses assign different colors to three vertices that the geometry check confirms form a triangle. Any proper four-coloring can permute its palette to make those assignments. [Offline receipt](replay.json)

The author reports that `cake_lpr` accepted all 3,207 cube refutations and a proof that the cubes cover the formula. The pinned release contains the certificate report, coordinates and formula. Replaying the lower bound requires the cube and coverage proof artifacts or a fresh checked refutation. Truth Harness has replayed the upper bound and formula binding for G440. [Author’s certificate report](https://github.com/numbersandcode/440-Vertex-Hadwiger-Nelson-5-Chromatic-Graph/blob/7905e11454634fe148e229e5f3a0ec4c0ee456e9/CERTIFICATE.txt)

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
