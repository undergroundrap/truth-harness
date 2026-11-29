# A concrete signed DAG optimum in Lean and NanoDa

Both kernels accept `dag_wire_optimum` for the exact canonical graph and witness in this packet. The two paths cost **3**, and every feasible disjoint pair costs at least **3**. The independent spectrum finds three disjoint pairs and one optimum. [Frozen specification](suite.json) · [Query bytes](query.json) · [Witness bytes](witness.json) · [Both-kernel acceptance](kernel-receipt.json)

Wide Integer Detour was frozen on 2026-11-29. Both independent cheapest routes use vertex 2, so the unrestricted cost **0** is infeasible. The feasible detour uses two edge costs whose magnitudes exceed the exact integer range of JavaScript numbers.

```truth-harness
expect: exact-computed
compute 9007199254741093 - 9007199254741090
```

A price of **3** at vertex 2 raises each route's checked lower bound to **3**. Disjoint paths pay that price at most once, so subtracting it gives **3** overall. Typed edge-membership proofs give the witness and a telescope proves the bound for all feasible paths. The theorem also proves by reduction that an independent Lean encoder produces the exact query and witness texts. The price packet supplies proof hints. The statement includes both encoded inputs and the optimum. [Price and potentials](price.json) · [Formal statement](Challenge.lean) · [Proof submitted to both kernels](Solution.lean)

Changing one graph cost by one changes the exact optimum to **4**. Applying the old proof against a trusted statement with those changed graph bytes fails comparison. Standalone preparation also rejects the stale witness binding, an edited witness cost, a potential above its edge bound, colliding paths, and noncanonical graph bytes. The exact Docker replay checks the generated source bindings, independent spectrum and oracle, and preparation controls. The proof commands rerun acceptance and replay in both kernels. [Scored evidence](scored.json)

```powershell
docker build --target dev -t truth-harness:disjoint-dag-kernel-input .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:disjoint-dag-kernel-input node evidence/disjoint-dag-kernel-input/replay.mjs
```

Use the locally built [Lean proof lane](../../docs/LEAN_PROOF_LANE.md) for the concrete theorem.

```powershell
$e = 'evidence/disjoint-dag-kernel-input'
$packet = '.truth-harness/proofs/dag-wire-optimum'
./tools/lean-export-proof.ps1 -Challenge "$e/Challenge.lean" -Solution "$e/Solution.lean" -Theorem dag_wire_optimum -Packet $packet
./tools/lean-export-proof.ps1 -Replay -Challenge "$e/Challenge.lean" -Theorem dag_wire_optimum -Packet $packet
```

The proof covers the optimum and existence of the displayed witness. The independent exact spectrum establishes its multiplicity. Other graph encodings and cases that need stronger lower bounds require additional proof support.
