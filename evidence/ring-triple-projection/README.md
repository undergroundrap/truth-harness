# Four-Label Reversal · November 29, 2026

This in-house case fixes four labeled routes through ten layers of a six-position ring. The source order is `[0, 1, 2, 3]` and the target order is `[0, 3, 2, 1]`. Each transition has signed stay and forward costs, and two different transitions contain a deviation priced three above their floors. The case, the feasible witness, the controls, and their expected outcomes were frozen before the checker runs. [Frozen suite](suite.json) · [Recorded replay](scored.json)

Every projected triple reverses. A collision-free path family that deviates on only one label would preserve the order of the triple omitting that label. Two distinct labels must therefore pay the surcharge. The explicit witness attains the lower bound by using the two deviation arcs. [Proof and theorem replay](../../docs/CYCLIC_ORDER_ROUTING_BOUNDS.md#four-route-triple-projection) · [Kernel acceptance receipt](kernel-triple-receipt.json)

```truth-harness
expect: exact-computed
compute 4 * (-2 + 1 + 3 - 1 + 2 + 0 + 1 - 2 + 2) + 2 * 3
```

## Replay comparison

| Case | One surcharge | Triple projection | Complete frontier |
| --- | ---: | ---: | ---: |
| Four-Label Reversal | [19, 22] | **22** | **22** |
| Cheaper unreachable deviation | [17, 22] | [18, 22] | **22** |
| Colliding witness | — | Rejected at layer 2 | — |

Both bound modes check the same 241-byte upper witness and enumerate zero joint states. They scan 110 arcs in the original case and 111 in the cheaper-deviation case. The projected lower bound is recomputed from the query and adds zero bytes of lower-bound certificate input. The complete frontier checker verifies 1,679 reachable state entries across the ten layers in either case, with a peak of 360 in one layer. Its compact certificate is 28,546 bytes per case. All sizes exclude the shared query.

The cheaper deviation starts at position 5 in the first layer, where no route starts. It lowers the scanned surcharge from 3 to 1. The projection proof still forces two deviations, while the bound remains loose because the scan includes the unreachable arc. The witness control changes label 1's layer-2 position to label 2's position and uses the correct query digest. Replay rejects the collision.

## Offline reproduction

Run from the repository root. The build provisions the image before the network-disabled replay.

```powershell
docker build --target dev -t truth-harness:ring-triples .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-triples node evidence/ring-triple-projection/replay.mjs
```

The script checks the frozen suite digest and compares the three methods on identical query bytes. The exact receipts record the verifier verdicts. The Lean receipt separately records acceptance of the general four-route statement with per-move cost premises.
