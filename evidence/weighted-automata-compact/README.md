# Replay a wide rational span within the byte budget

The two 16-state rational machines use conjugate transition matrices with coefficients of 120 digits. Their equivalence has a 16-row invariant. A dense certificate takes **240,614 bytes** and exceeds the 64 KiB limit. The same span replays from a **3,408-byte** certificate using prefix links to reconstruct the exact basis.

| Work measured | Value |
| --- | ---: |
| Serialized query | 35,070 bytes |
| Discovery | 18,510 exact scalar operations |
| Compact replay | 16,482 exact scalar operations |
| Independent comparison | 33 words and both similarity products |

The equivalence producer keeps a dense span when it fits. The compact representation starts from the signed initial row and uses only links to a prior basis row and a letter. Replay reconstructs the exact rows before checking the usual closure and zero-output conditions. Existing dense artifacts reproduce byte for byte.

The edited control replaces the right final column and first distinguishes at length 15. The checker also rejects forward links, an unknown letter, false closure coordinates, and a stale certificate. [Frozen construction and controls](suite.json) · [Replay and metrics](scored.json)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-compact/replay.mjs
```

The same typed closure theorem applies after basis reconstruction. The serialized path-link parser and reconstruction remain in exact replay. The typed expression-input bridge currently requires a dense span. [Kernel closure theorem](../../docs/examples/lean-weighted-automata-equivalence/)
