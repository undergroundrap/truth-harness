# Verify a Hum SHA-256 rewrite

**Ocean Bennett / Truth Harness · November 30, 2026**

Lean and NanoDa verify that factoring the SHA-256 majority expression preserves its result on every triple of 32-bit words. Rust emitted different instructions for the two forms. Each body has six instructions in 11 bytes, and the whole-digest timing samples show no clear speedup. [Frozen plan](plan.json) · [Measurements](measurement.json)

The pinned input is Hum’s compiler hashing crate at commit `74fbbef7e70db8f5249589ffa257d6aeca1b9fbe`. The experiment changes one expression in a temporary copy of the crate. The Boolean majority identity is standard. [Hum source](https://github.com/undergroundrap/hum-lang/blob/74fbbef7e70db8f5249589ffa257d6aeca1b9fbe/crates/hum-sha256/src/lib.rs) · [FIPS 180-4 §4.1.2](https://csrc.nist.gov/pubs/fips/180-4/upd1/final)

```rust
// Original
(a & b) ^ (a & c) ^ (b & c)
// Candidate
(a & b) | ((a | b) & c)
```

The proof checks each output bit and lifts that identity to the complete word. The same word flows into the unchanged wrapping addition and round transition. Replacing the outer OR with XOR gives `0` on `(1, 1, 1)`, where the original returns `1`. [All-input theorem and counterexample](majority/Solution.lean) · [Independent receipt](majority/receipt.json)

## Signed comparison controls

The native Hum sign example selected the expected literal at both signed limits, −1, 0 and 1. Withholding stdout authority produced exit 1 and zero stdout bytes. The separate 64-bit theorem proves that summing the signed `>= 0` and `> 0` indicators preserves the tag and selected literal for every input. The all-one word selects `negative` under signed comparison and `positive` under the unsigned substitution. [Native results](native-control.json) · [Independent sign receipt](sign/receipt.json)

A temporary capture-only build records the same 55 relocation-free Cranelift bytes at all five inputs. It reproduces the original output receipts and reaches the authority denial before producing a capture. The machine theorem decodes the exact branches and verifies one store of the expected tag and a zero return status for every signed word, given a valid caller stack and separate result slot. Replacing the signed jump with the unsigned jump produces the wrong tag on −1. Splitting the proof into concrete flag paths and a signed-word lemma avoids the initial 200,000-heartbeat limit. [Captured bytes](sign/native.hex) · [Capture record](sign/capture.json) · [Initial proof attempt](sign/machine-heartbeat-limit.tar.gz) · [Machine proof](sign/machine-receipt.json)

## Measure the emitted code

The study uses Rust 1.96.0 with LLVM 22.1.2, `x86_64-unknown-linux-gnu`, `x86-64-v3` and `opt-level=3`. Both compiler runs pass the pinned crate’s known-answer and length-boundary tests. The paired timings run nine rounds per input size on one AMD Ryzen 7 8845HS Docker CPU, alternating which arm runs first. Values below are medians per batch. The reported ratio is the median of the paired candidate-to-baseline ratios. [Raw timing samples](timing.json) · [Compiler and machine bytes](measurement.json)

| Payload bytes | Digests per batch | Original ms | Candidate ms | Paired ratio |
| ---: | ---: | ---: | ---: | ---: |
| 64 | 50,000 | 19.418 | 19.473 | 1.0184 |
| 4,096 | 4,096 | 49.087 | 49.042 | 1.0011 |
| 65,536 | 256 | 48.173 | 48.910 | 1.0124 |

Each input size has paired samples on both sides of parity. Both isolated bodies occupy 11 bytes. The timing evidence leaves the original expression in place.

### Longer timing replication

All 90 blocks completed on one pinned logical CPU in 2 hours 36 minutes. Each block used the same three payloads with 50 times the original number of digests per batch. The comparison alternated the first arm and rotated among three layouts. AB and BA exchange crate identities while keeping the original and candidate source roles fixed. AA compiles the original source under both identities. [Public freeze](https://github.com/undergroundrap/truth-harness/commit/e27ebe1215e609cfba26ee13d510d564d90b507b) · [Run limits and exits](timing-repeat/run.json)

| Payload bytes | AB median ratio | BA median ratio | AA median ratio |
| ---: | ---: | ---: | ---: |
| 64 | 0.99998 | 1.00046 | 1.00243 |
| 4,096 | 1.00419 | 1.00288 | 1.00161 |
| 65,536 | 1.00278 | 1.00267 | 1.00114 |

The table uses the median of 30 block medians per cell. Lower ratios favor the second arm. Every 10th-to-90th percentile interval spans parity, including the same-source controls. The recorded symbol tables show that exchanging crate identities preserves the two implementations’ relative text offsets. The measured ratios show no repeatable speedup on this host. [Complete timing observations](timing-repeat/observations.tar.gz) · [Recomputed scores](timing-repeat/scored.json)

## Verify the original object bytes

The proof checks both original 1,072-byte ELF objects. It locates the executable section and `hum_majority` symbol, requires that the symbol spans the section, and checks that no relocation targets those code bytes. The controls change the ELF class, redirect a relocation to the code section, and change the function size. The two kernel-checked byte lists are the inputs to the instruction theorem. [ELF receipt](elf/receipt.json) · [Exact object files as hex](elf)

The machine theorem decodes the unprefixed register-only `mov`, `and`, `or` and `xor` instructions followed by a near `ret`. Under System V x86-64, it proves that both bodies return the original 32-bit result for every input and arbitrary incoming `eax`. It assumes an ordinary valid caller stack and models the low 32 bits of the caller-saved integer registers. Changing the candidate’s final OR to XOR reproduces the `(1, 1, 1)` counterexample. The scope is the two isolated functions under these instruction semantics. The complete compiled digest is exercised by the crate tests and timings. [Machine receipt](machine/receipt.json) · [Intel instruction reference](https://cdrdv2-public.intel.com/789581/325383-sdm-vol-2abcd.pdf) · [System V x86-64 ABI](https://gitlab.com/x86-psABIs/x86-64-ABI/-/blob/master/x86-64-ABI/low-level-sys-info.tex)

The initial array formulation exceeded the 16 MiB export limit and its solution hit the 1 GiB memory cap. Balanced 16-byte lookups replayed the same objects with a 1,456,174-byte solution export. The archived dense source can reproduce the reported limit in the same admission image. [Measured limits](elf/limits.json) · [Dense sources](elf/dense-limit.tar.gz)

## Check the inlined LLVM fragment

Rebuilding both variants with the same crate identity produces `digest_checked` text symbols of 1,193 and 1,192 bytes. The kernel-checked isolated bodies above are 11 bytes each. In the compiled crate, the executable check traces the four pure `i32` instructions that produce the majority word. It matches the three loop inputs and requires that the temporary values have no users outside those four instructions. After replacing the checked slice with a common interface and renaming the SSA values, the remaining LLVM modules match byte for byte. The unchanged consumer is the wrapping `add i32`. Both kernels verify the expressions extracted from the two real modules for all defined words. [Context check and symbol sizes](ir/context.json) · [Exact compiled inputs](ir/inputs.tar.gz) · [Word proof](ir/receipt.json)

Changing an instruction outside the slice fails the module comparison. Changing the final OR inside the slice keeps the surrounding module equal and gives a counterexample in the word proof. A separate proof covers 64 triples in an abstract bit model with concrete bits, independent `undef` choices at each use, and strict poison propagation. With `a = 1`, `b = undef` and `c = 1`, the original permits both bits and the candidate permits only `1`. The reverse refinement fails in that model. The model’s independence assumption is explicit. [Abstract bit proof](ir/refinement-receipt.json) · [LLVM language reference](https://llvm.org/docs/LangRef.html) · [LLVM undefined-behavior manual](https://llvm.org/docs/UndefinedBehavior.html)

## Offline replay

Prepare the [pinned Node and proof images](../../docs/LEAN_PROOF_LANE.md), the Rust image named in `plan.json`, and a Git archive of the pinned Hum commit. Mount the extracted Hum tree at `/hum`, this evidence directory at `/study`, and a fresh working directory at `/out`. Use networking disabled, a read-only container root, all capabilities dropped, no new privileges, one CPU, 1 GiB of RAM and 64 PIDs. The Rust compiler needs a small writable, executable `/tmp`.

```bash
# In the Node image
node /study/prepare-input.mjs /hum /out
# In the pinned Rust image
bash /study/measure.sh /study /out
# In the Node image, verify fresh ELF bytes and recalculate the saved statistics
node /study/summarize.mjs /out /study/timing.json
```

To rerun the native sign control, cache Hum’s locked crate dependencies once, then build the original checkout in the offline Rust image with `cargo build --offline --locked --release --bin hum`. Run `bash /study/native-control.sh /target/release/hum /out` from `/hum` in the same pinned image. Use a writable Cargo target directory during the build.

For the capture replay, run `node /study/sign/capture-source.mjs /hum/src/backend_cranelift.rs /out/backend_cranelift.rs` in the offline Node image. Bind that generated file read-only over the original in a separate Hum build and use a fresh target directory. Add `--capture` to the native control command. Each resulting binary body matches `sign/native.hex`. Run `node /study/sign/render-machine.mjs /out` in the offline Node image to generate the two Lean inputs for `HumSignMachine.nativeTag`.

Check `sign`, `majority`, and `machine` with `tools/lean-export-proof.ps1` and their saved `Challenge.lean` and `Solution.lean`. Their theorem names are `HumSign.controls`, `HumMajority.rewriteAndControl`, and `HumMajorityMachine.emittedBodies`. For `HumMajorityElf.binding`, first use `node /study/elf/render.mjs /out` in the offline Node image with a fresh output directory. Use the generated challenge and solution in the same proof command.

```powershell
$proof = 'evidence/hum-rewrite/majority'
./tools/lean-export-proof.ps1 -Challenge "$proof/Challenge.lean" -Solution "$proof/Solution.lean" `
  -Theorem HumMajority.rewriteAndControl -Packet '.truth-harness/hum-majority-replay'
```

To replay a saved export on the image recorded in its receipt, unpack `solution.ndjson.gz` to `solution.ndjson` in a fresh packet directory and copy in the receipt. Run the same script with `-Replay`, the trusted challenge, and the packet directory. Fresh proof submission regenerates the export from the included solution.

For the inlined case, unpack `ir/inputs.tar.gz` to an `/emit` mount. To regenerate those inputs, run `bash /study/ir/emit.sh` in the Rust image once per variant. Mount the prepared variant at `/pinned`, the preparation output containing the compiler flags at `/config`, and the variant’s empty folder at `/out`. In the offline Node image run `node /study/ir/render.mjs /emit/baseline /emit/candidate /out`. The resulting `context.json` matches the saved record. The generated word and refinement inputs use the theorem names `HumMajorityIr.inlinedMajority` and `HumMajorityBitModel.refinement`.

To check the longer timing summary, unpack `timing-repeat/observations.tar.gz` to a read-only `/observed` mount and run `node /study/timing-repeat.mjs --summarize /observed` in the offline Node image. To collect new timings, first run `node /study/timing-repeat.mjs --prepare /out` with a fresh writable directory, then run `bash /study/timing-repeat.sh /study /prepared /out` in the pinned Rust image. The original preparation output goes at `/prepared`. Use the [frozen resource limits](timing-repeat-plan.json), including the logical CPU pin and 10,800-second watchdog.
