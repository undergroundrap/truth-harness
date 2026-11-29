# Check a tight finite witness horizon without enumerating words

The two 16-state machines rotate on `a` with wrap weights 2 and 3. Letter `b` multiplies each state by 5 without moving it. Both machines start at position zero and read out position fifteen. The first distinction is `a` repeated **31** times and has outputs **2** and **3**.

The 31-row cost-tagged span certifies equality below cost 31. With unit letter costs, that rules out **2,147,483,647** shorter words over two symbols. The certificate is **12,299 bytes** and replays with **616** exact scalar operations. The independent oracle uses the number of advances and wraps to cover every shorter word. The earlier plain witness gives the same word, and its receipt records only the inequality. [Frozen case](suite.json) · [Exact scores and controls](scored.json)

Lean and NanoDa verify the general finite horizon. Given a shortest nonzero word, its prefix rows are independent. If a linear combination vanishes, take its latest active prefix and append the rest of the shortest word to every summand. Earlier prefixes produce shorter zero-output words and the chosen prefix yields a nonzero output. This contradiction bounds the number of prefix rows by the ambient dimension. Applied to the signed difference of two machines, the maximum needed witness length is the combined dimension minus one. The same argument proves the length cap for a shortest cheapest word with any nonnegative integer letter prices. Removing the segment between the two prefixes cannot increase price. A removal at equal price strictly shortens the word. The underlying dimension bound is known and the frozen instance exercises the exact cap. [Length bound receipt](kernel-horizon-receipt.json) · [Cheapest-word bound receipt](kernel-cheapest-horizon-receipt.json) · [Kiefer, Theorem 2.3](https://arxiv.org/pdf/2009.01217)

```powershell
docker build --target dev -t truth-harness:dev .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges truth-harness:dev node evidence/weighted-automata-horizon/replay.mjs
```

Exact replay rejects a shorter proposed word, a false lower price and a stale binding. The typed theorem works on finite rational linear models. The concrete serialized automata and certificate are covered by exact replay.
