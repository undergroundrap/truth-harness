# Raw LRAT scaling on the fixed 14-wire prefix

With the first 40 comparators fixed, the solver searches for completions with up to ten or eleven slots. The warm trial starts with the least input producing each distinct unsorted output after the prefix. The cold trial starts with an empty sample and adds the least counterexample after each failed candidate. The same experiment covers prefixes 36, 34, and 32. Those six searches reach their budgets. [Plan](plan.json) · [Solver and trace measurements](observations.json)

For ten slots, the warm trial produces an UNSAT log after one round and the cold trial after 20. For eleven slots, both trials produce a 51-comparator network that sorts all 16,384 binary inputs. The ten-slot solver logs are 145,072,101 and 138,996,440 bytes respectively. The existing [prefix-40 proof](../../composed-bounds/README.md) independently establishes the scoped lower bound by subset coverage.

The two-pass measurement checks ASCII syntax and chronological positive hints, then follows the dependencies of the last empty clause. It reproduces the five-wire closure of 4,085 additions and 136,298 references. At fourteen wires the retained warm and cold traces would still occupy 82,902,696 and 92,370,800 bytes as ASCII. Both exceed the ordinary 4 MiB parser gate. The measurement establishes the dependency counts. Checking Boolean propagation and admitting these raw logs remain open. [Trace measurement plan](trace-plan.json) · [Streaming script](measure-rup.mjs)

## Offline replay

Build the pinned [solver image](../../raw-sat/README.md#offline-replay). This trial regenerates the large proof log in local scratch storage and checks its dependency counts. Use `cold` in a fresh directory to run the other arm.

```powershell
$repo = (Get-Location).Path
$out = (New-Item -ItemType Directory .truth-harness/sorting-raw-scale).FullName
$p = 'evidence/sorting-network/raw-proof-bundles/scale'
$flags = @('--pull=never','--rm','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','1g','--memory-swap','1g','--cpus','2','--pids-limit','64')
docker run @flags --mount "type=bind,src=$repo,dst=/source,readonly" --mount "type=bind,src=$out,dst=/evidence" --entrypoint node truth-harness:sorting-solver "/source/$p/run-sat.mjs" 0 outputs /evidence
docker run @flags --mount "type=bind,src=$repo,dst=/source,readonly" --mount "type=bind,src=$out,dst=/evidence,readonly" --entrypoint node truth-harness:sorting-solver "/source/$p/measure-rup.mjs" /evidence/query.cnf /evidence/proof.lrat
```
