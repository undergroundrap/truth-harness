# Full published 9-wire lower-bound replay

On November 29, 2026, the Isabelle/HOL-extracted checker from Jannis Harder's `sortnetopt` accepted a new certificate for **every 9-wire sorting network needing at least 25 comparators**. The independently replayed 25-comparator construction supplies the matching upper bound. This reproduces the published optimum. The extracted checker establishes the full lower bound, and the Lean and NanoDa receipt covers the named fixed-prefix subcase. [Published optimum](https://arxiv.org/abs/1405.5754) · [Harder's certificate method](https://arxiv.org/abs/2012.04400) · [Construction and prefix proof](../README.md)

The cited Rust generator searched, pruned, and produced a 12,014-step, 1,535,264-byte certificate in a read-only, network-disabled container with a scoped output mount. In a second offline container, the extracted Haskell checker replayed the saved certificate and returned `Just (9,25)`. Raising the parsed root bound from 25 to 26 returned `Nothing`. Peak container memory was 43,712,512 bytes for generation and 11,730,944 bytes for the positive replay. The positive replay took 3.30 seconds including Docker startup. [Frozen certificate](proof.bin.gz) · [Receipt and resource measurements](receipt.json)

The author's pipeline parses the binary certificate in Haskell and hands those parsed data to the verified checker. The upstream proof covers the checker and its lower-bound conclusion for the parsed data. The local replay binds the compressed and raw certificate digests, checks the literal positive result, and runs the edited-bound control. [Upstream source at the replayed commit](https://github.com/jix/sortnetopt/tree/0b5d09c47446096f9e3a0812b35afc72b7f2a718)

## Reproduce offline

Prepare the checker image from the pinned author source. These setup commands fetch source and packages.

```powershell
$upstream = '.truth-harness/sortnetopt-source'
git clone https://github.com/jix/sortnetopt.git $upstream
git -C $upstream switch --detach 0b5d09c47446096f9e3a0812b35afc72b7f2a718
docker build --platform linux/amd64 --file evidence/sorting-network/full-nine/Dockerfile --tag truth-harness:sortnet9-checker $upstream
```

Check the published certificate and the raised-bound control independently in Docker.

```powershell
$inputDir = (Resolve-Path evidence/sorting-network/full-nine).Path
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --memory-swap 1g --cpus 2 --pids-limit 64 --user 10001:10001 --tmpfs /tmp:rw,nosuid,nodev,size=32m --mount "type=bind,src=$inputDir,dst=/inputs,readonly" --entrypoint /bin/sh truth-harness:sortnet9-checker /inputs/replay.sh
```

The expected result is `status: "replayed"`, `lowerBound: 25`, and `raisedBound26: "rejected"`.
