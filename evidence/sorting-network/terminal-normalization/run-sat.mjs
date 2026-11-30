import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { allActions } from "../../../tools/sorting-network-proof.mjs";
import { pickId, runCase } from "../../../tools/sorting-network-sat.mjs";
import { normalized } from "../../../tools/sorting-network-sat-pruning.mjs";

const json = path => JSON.parse(readFileSync(path, "utf8"));
const local = name => new URL(name, import.meta.url);
const plan = json(local("plan.json"));
const [index, arm, out] = process.argv.slice(2);
const sample = plan.cases[Number(index)];
assert.ok(sample && plan.arms.includes(arm));
let prior = {};
if (sample.prior === "prefix-forty-output-sample") {
  const scale = json(local("../raw-proof-bundles/scale/observations.json"));
  const published = json(local("../frozen.json")).cases.find(c => c.key === "sorting-network/published-14-size-51");
  prior = { prefix: published.layers.flat().slice(0, 40), tests: scale.solvers.find(r => r.case === 0 && r.arm === "outputs").initialTests };
} else if (sample.prior) {
  prior = json(local("../../../" + sample.prior));
}
const prefix = prior.prefix ?? sample.prefix;
const initialTests = prior.tests ?? [];
const choices = allActions(sample.wires);
const constraints = choices.flatMap((chosen, chosenIndex) => {
  if (chosen === null || chosen[0] + 1 === chosen[1]) return [];
  const successors = choices.flatMap((later, laterIndex) =>
    later && (later.includes(chosen[0]) || later.includes(chosen[1])) ? [laterIndex] : []);
  return [{ chosenIndex, successors }];
});
const terminal = {
  dimensions(wires, slots, tests) {
    const base = normalized.dimensions(wires, slots, tests);
    return { ...base, clauses: base.clauses + Math.max(0, slots - 1) * constraints.length };
  },
  *clauses(wires, prefix, slots, tests) {
    yield* normalized.clauses(wires, prefix, slots, tests);
    for (let stage = 0; stage + 1 < slots; stage++) {
      for (const { chosenIndex, successors } of constraints) {
        const clause = [-pickId(stage, choices.length, chosenIndex)];
        for (let future = stage + 1; future < slots; future++) {
          for (const id of successors) clause.push(pickId(future, choices.length, id));
        }
        yield clause;
      }
    }
  }
};
const began = Date.now();
const result = runCase({ key: sample.key, wires: sample.wires, prefix, slots: sample.slots }, plan.limits,
  { out, encoding: arm === "terminal" ? terminal : normalized, initialTests });
const record = { ...result, arm, expected: sample.expected, elapsedMs: Date.now() - began,
  cnfBytes: statSync(out + "/query.cnf").size, peakBytes: Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8").trim()) };
writeFileSync(out + "/result.json", JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ key: result.key, status: result.status, rounds: result.rounds.length, elapsedMs: record.elapsedMs,
  lratBytes: record.lratBytes, cnfBytes: record.cnfBytes, peakBytes: record.peakBytes }));
