# Bounded minimum certificate review

This offline checker has two fixed adapters. The submission supplies a certificate, and the reviewer supplies a SHA-256 pin for the trusted scope. The scope binds the domain, eligibility, cost, and fixed inputs. The certificate format is `truth-harness.bounded-minimum-certificate.v1`.

## Verdict

`VERIFIED` means that the adapter admitted the exact incumbent body and independently accounted for every allowed cheaper candidate. The shared checker requires a bijection between the adapter's obligation IDs and the submitted rows, including their exact terms. It accepts an obligation only when the adapter checks an exclusion or a lower bound at least as large as the incumbent cost. An explicit null witness, unavailable required observation, or insufficient lower bound yields `INCONCLUSIVE` with the first unresolved obligations. A missing or duplicate row, mismatched term, wrong body, or contradicted certificate yields `REJECTED`. A recomputed packet digest establishes integrity only.

Coverage is an executable check. The `VERIFIED` result is local to the pinned scope. Code size is the sole metric.

## Integer sign

The pinned grammar has 2,844 terms in frozen zero-based order. Its atoms are `0`, `1`, `2`, and the zero-extended comparisons `<`, `<=`, `==`, `!=`, `>=`, `>` with zero. Each ordered pair of atoms has five wrapping i64 binary operators (`ADD`, `SUB`, `AND`, `OR`, `XOR`) and six predicate-selects. The remaining terms put either nesting of two predicate-selects over three constants. Every term is constant on each of the negative, zero, and positive input classes. The required tags are `0`, `1`, and `2`. Both source orders of the known `Ge + Gt` control and its exact emitted body are excluded.

The byte metric covers the full finalized allocation, including padding and constant-pool bytes, with zero relocations and the exact buffer checked. The prescribed lowering eagerly lowers children in source order and uses signed comparisons, zero extension, a tag store, and zero status. The target is x86-64 Linux System V, `i32(i64 signed_input, i64 opaque, *mut i64 result)`, on Cranelift 0.133.1 with pinned native ISA flags, `is_pic=false`, and `use_colocated_libcalls=false`. The pinned machine grammar admits straight-line register operations, one result-slot store, and return, with the canonical RBP frame when present. The candidate must be strictly shorter than the pinned Hum baseline.

The signed-i64 theorem binds the exact incumbent bytes under the modeled instruction semantics. It assumes a valid caller stack and return address and a valid disjoint eight-byte writable slot in RDX. It covers the tag and store count, zero status, restoration of RBP, preservation of the other nonvolatile registers, and the expected stack delta after return. Lean and NanoDa replay apply to the incumbent. The lower bound comes from independent term enumeration, exact sign-class evaluation, and measurement of emitted extents by the pinned emitter.

## SHA-256 Choice

The window lives in the pinned x86-64 Linux ELF at the reported `hum_sha256::digest_checked` address. The 120 canonical instruction classes are `MOV`, `AND`, `OR`, and `XOR` over ordered pairs of EAX, EDX, ESI, EDI, and R8D, `NOT` and `OR -1` on any of those registers, and `XCHG` over unordered distinct pairs. Cost is the byte count of the canonical encoding, including any REX prefix. The cheapest incumbent has eight bytes, and the strict bound covers every sequence through byte seven.

The five initial 32-bit registers vary independently. EAX, EDX, and ESI are preserved, and EDI becomes `(EDX & ESI) | (~EDX & EAX)` using the initial values. The surrounding loop contract permits changing R8D and arithmetic flags and gives the live input registers zero upper halves. The ELF check binds the exact incumbent and checks the following flag overwrite and R8D assignment. The model is straight-line 32-bit register semantics for the window.

All instructions in this grammar act bitwise and uniformly. Five masks over the 32 one-bit assignments therefore represent the exact required word semantics. The closure witness starts at the exact initial state, contains no accepting state, and gives every affordable successor a label no greater than the prefix label plus its cost. Induction covers all allowed shorter sequences. This adapter uses an executable instruction model and closure checker.

The separate [weighted closure Lean reference](examples/lean-weighted-closure/README.md)
replays the generic argument, three-state controls, and the one-byte Choice fixture.

## Replay

The lightweight regression command is `python3 -B tools/bounded-minimum/test_minimum.py`. It exercises the sign adapter with synthetic compiler and kernel receipts at the local observation boundary. It exercises the real Choice closure checker on a one-byte prefix cover and checks exact window binding for two equivalent bodies. The full packet replay uses the pinned Linux amd64 runtime with Python 3.11+ and GNU binutils. Keep the runtime offline and mount the tools and input packets read-only.

Generate the sign IR with `sign.py ir`, replay it with the pinned local emitter, then use the existing `tools/lean-export-proof.ps1 -Replay` for `HumSignPilot.emittedSign` and `HumSignMachine.nativeTag` against their pinned Challenge and export packets. Put `ir.tsv`, `observed.tsv`, `winner-replay.json`, and `reference-replay.json` in a reviewer-controlled local directory. The sign CLI treats that directory as trusted input. Supplying a downloaded JSON receipt here does not authenticate it. With the option omitted, a sign packet that merely carries claimed observations remains incomplete.

With `SIGN_DIR`, `CHOICE_DIR`, and `LOCAL_SIGN` denoting the read-only mounts and the two scope pins supplied independently, the executable replay commands are:

```sh
python3 -B tools/bounded-minimum/sign.py verify "$SIGN_DIR" "$SIGN_SCOPE" "$SIGN_DIR/certificate.json" --local-observations "$LOCAL_SIGN"
python3 -B tools/bounded-minimum/choice.py "$CHOICE_DIR" "$CHOICE_SCOPE" "$CHOICE_DIR/certificate.json"
```

The full packets and their local provenance stay outside the source tree. Compare executable coverage receipts with the saved results, and record the Lean/NanoDa receipts separately. The checker provides no packet publication, result tally, or production admission.
