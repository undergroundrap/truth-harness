# Switchyard bottleneck replay · November 29, 2026

The previous [fixed-routing join](../fixed-routing-composition/README.md) gave a lower bound of 6 and a feasible upper bound of 7. This continuation reopens the exact same query and upper witness. Two fresh agents received the graph and branch interface only. Each chose arc index 2 (`3→4`) and submitted a table of shortest costs for each original fixed pair. Both tables and both lower bounds independently replayed. [Protocol](protocol.md) · [Frozen prompt and source hashes](freeze.json) · [Raw responses](responses.json)

| Only use of arc 2 | Checked branch lower bound |
| --- | ---: |
| Unused | 15 |
| Source 0 | 9 |
| Source 1 | 7 |
| Source 2 | Impossible |

The new lower bound is **7**. The original fixed-route witness still replays at **7**, so both joins certify the same original optimum. The lower-bound replay uses two-state DAG shortest paths for each prescribed pair. The earlier exhaustive oracle does not participate. The saved receipt replays the old `[6, 7]` join separately and binds the new result to the original query and witness bytes. [Scored replay and dependencies](scored.json) · [Mathematical scope and input contract](../../docs/BOTTLENECK_ROUTING_BOUNDS.md)

The controls reject a fabricated reachable cost and a capacity-two arc under the one-owner rule. A different capacity-one arc gives a valid but loose interval, which stays bounded. The experiment tests continuation on one public instance with two fresh contexts, keeping the conclusion limited to the checked instance and observed trials. [Control receipts](scored.json)

## Replay in Docker

Run from the repository root. Image provisioning can require internet. The replay is offline. Pass the historical image ID as a frozen packet binding while Docker selects the actual runtime by tag.

```powershell
docker build --target dev -t truth-harness:bottleneck-evidence .
$binding = (Get-Content -Raw evidence/bottleneck-routing/freeze.json | ConvertFrom-Json).image
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges `
  truth-harness:bottleneck-evidence node evidence/bottleneck-routing/study.mjs score $binding
```
