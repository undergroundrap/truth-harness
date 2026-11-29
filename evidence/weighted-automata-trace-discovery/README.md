# Discovering trace weights on a two-stage series

A two-stage input series needs **5** unrestricted states and **6** nonnegative states. On its full selected Hankel block, the best uniform trace certificate only gives five. Exact elimination proposes nonuniform weights, and independent replay raises the certified lower bound to six. [Frozen series and controls](suite.json) · [Scores and certificates](scored.json)

| Case | Best uniform quotient | Discovered quotient | Exact state count | Discovery / lower replay operations | Certificate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Misweighted Observables | 144/31 | 76/15 | 6 | 333 / 177 | 3529 bytes |
| Tiny Trace Margin | 18000000000000000000000018/4000000000000000000000003 | 10000000000000000000000006/2000000000000000000000001 | 6 | 333 / 177 | 3983 bytes |

The 2026-11-29 freeze fixes a signed-rank-deficient four-by-four word coefficient matrix. Two sentinel pairs contribute the start and final coordinates. The independent Python oracle enumerates all 24 column permutations of the same four middle-word labels. Exactly four permutations have positive diagonals. It verifies the best uniform quotient and evaluates the discovered scaling by exact rational arithmetic. It also checks the alternating row dependence and a rank-three triangular minor. The positive six-state cycle-free realization gives the independent upper witness. [Independent oracle](oracle.py)

With a column offset of `10^24`, the optimized quotient is exactly 5 plus `1/2000000000000000000000001`. A repeated pair makes the linear system singular, and replay preserves the uniform interval. A smaller column offset closes using uniform weights already. A stale query digest rejects.

```truth-harness
expect: exact-computed
compute 76 / 15 - 5
```

```powershell
docker build --target dev -t truth-harness:weighted-automata-trace-discovery .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:weighted-automata-trace-discovery node evidence/weighted-automata-trace-discovery/replay.mjs
```

The producer proposes a scaling. The same exact trace checker replays the resulting certificate, and the previously admitted theorem supplies the typed implication. Global optimization of the scale and selection of the best observation words remain open. [Trace theorem and proof replay](../weighted-automata-trace/README.md)
