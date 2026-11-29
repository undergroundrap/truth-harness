# Routing bounds across forced separators

Three Crossing Blocks has optimum **22**. Both split checkers certify it, and the complete frontier agrees. Replaying each segment separately reduces route arc relaxations from **2,981** to **567**, plus **984** arc checks to establish the cuts. The segmented packet uses **392** bytes. The flat packet uses **366** bytes and the complete frontier uses **3,299** bytes. Both split checkers enumerate zero joint routing states. [Frozen suite](suite.json) · [Replay output](scored.json)

The 2026-11-29 freeze combines three remapped copies of Four-Crossing Price Gap. Each copy moves the paid bypass one layer inward and leaves room for two other labels. The three copies use the label pairs `[0, 1]`, `[1, 2]`, and `[2, 3]`. A reused six-leaf policy checks each block. The forward and backward reachability intersection is a distinct singleton for every label at layers **6** and **12**. Any feasible family therefore crosses these cuts at the checked positions, and its segment costs add. The three local bounds are **8**, **5**, and **9**. [Base graph](../ring-price-ceiling/suite.json) · [Reused policy](../ring-vertex-splits/policies.json)

```truth-harness
expect: exact-computed
compute 8 + 5 + 9
```

The cycle control adds label pair `[3, 0]`. Label **0** can then reach its final target from positions **0** and **1** at layer **6**. Replay rejects the proposed cut despite the complete frontier certifying the control's optimum **25**. Controls also reject a wrong query digest, unordered or endpoint cuts, a missing segment tree, a tree that splits at its endpoint, and a colliding witness. A positive price charged at a forced cut preserves the exact held-out answer.

Lean and NanoDa prove that a typed feasible family visits the unique reachable cut positions and that bounds for the two slices sum to an original lower bound. Repeating the rule covers multiple cuts. The executable validates the singleton premises and runs the existing tree checker on the slices. Evidence covers bounded adjacent-layer input. General interfaces with several feasible positions and the serialized-to-typed conversion remain open. The two arc counters measure different work. Wall-clock timing remains unmeasured. [Acceptance receipt](kernel-forced-separator-receipt.json)

```powershell
docker build --target dev -t truth-harness:ring-segments .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:ring-segments node evidence/ring-segments/replay.mjs
```
