import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareFixedFirstSortingProof, sortingModelSource } from "../../../tools/sorting-network-prefix-proof.mjs";
import { runCase } from "../../../tools/sorting-network-sat.mjs";
import { normalized } from "../../../tools/sorting-network-sat-pruning.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const frozen = read("two-prefix-plan.json");
assert.equal(sha256(frozen), "d7ae6cefd6f4a552f06a41011271758bcc4b87b7793b69fe7430eb8e197ea645");
assert.equal(sha256(read("two-prefix-control.json")), "00ed6fc1a7c20ae3bdf82bfc4a141dc875673c80df6521a3ab212876f44c0a2d");
const plan = JSON.parse(frozen);
const firstFrozen = read("first-plan.json");
assert.equal(sha256(firstFrozen), "cb64b2ba0ef67ed84109ab98020478aba6fe848ce020ef3dcae2b74a76c9c754");
const firstPlan = JSON.parse(firstFrozen);

function sourceFor(name) {
  if (name === "first") {
    return prepareFixedFirstSortingProof(json("raw-three/result.json"), read("raw-three/query.cnf"), read("raw-three/proof.lrat"));
  }
  assert.ok(["four", "false-five"].includes(name), "Choose first, four or false-five");
  const models = ["Rup", "Network", "OneStep", "PackedConstruction", "Reachability", "EndGame", "Normalization",
    "FirstComparator", "TwoPrefixGeneric", "TwoPrefixCases", "PrefixReflection", "ThreePrefixCases", "TwoPrefixDemo"];
  const intro = models.map(sortingModelSource).join("\n\n") + `
open TruthHarness.Sorting TruthHarness.Sorting.FirstComparator
set_option Elab.async false
set_option maxRecDepth 32768

def minimumWidth : 4 ≤ 4 := by decide
def samples : List Nat := List.range 16

`;
  const theorem = "every_three_prefix";
  const slots = name === "four" ? 2 : 3;
  const statement = `theorem ${theorem} :
    ∀ candidate : Network 4, candidate.length ≤ ${slots + 2} → ¬Sorts Nat.le candidate := by\n`;
  const shapes = ["disjoint", "sharedLow", "chainUp"];
  const proofs = shapes.map(shape => `private theorem excludes_${shape} :
    deniesCompleting (pattern minimumWidth .${shape}) ${slots} samples = true := by decide +kernel`).join("\n\n");
  const application = `  exact excludeThreePrefixes minimumWidth ${slots}\n` +
    shapes.map(shape => `    (deniedTail _ _ _ excludes_${shape})`).join("\n") + "\n";
  return {
    theorem, challenge: intro + statement + "  sorry\n",
    solution: intro + proofs + "\n\n" + statement + application,
  };
}

function scoreProof(name, path) {
  const source = sourceFor(name);
  const proof = json(path);
  assert.equal(proof.status, "accepted");
  assert.equal(proof.theorem, source.theorem);
  assert.equal(proof.challenge_sha256, sha256(source.challenge));
  assert.equal(proof.submitted_source_sha256, sha256(source.solution));
  assert.deepEqual(proof.kernels, ["lean", "nanoda"]);
  return proof;
}

function loadRun(group, variant) {
  const { wires, slots, key, expected } = plan.groups[group];
  const { prefix, name } = plan.prefixes[variant];
  const run = json(`solver-runs/${group}-${variant}.json`);
  const limits = group === 2 ? plan.researchLimits : plan.knownLimits;
  assert.deepEqual([run.wires, run.slots, run.key, run.shape, run.status], [wires, slots, key, name, expected]);
  assert.deepEqual(run.prefix, prefix);
  assert.ok(run.rounds.length <= limits.rounds);
  assert.ok(run.cgroupPeakBytes <= limits.memoryBytes);
  assert.match(run.dimacsSha256, /^[a-f0-9]{64}$/u);
  checkRounds(run, wires, slots);
  const last = run.rounds.at(-1);
  if (expected === "unsat-log") {
    assert.equal(last.solverStatus, 20);
    assert.ok(run.lratBytes > 0);
    assert.match(run.lratSha256, /^[a-f0-9]{64}$/u);
  } else {
    assert.equal(last.solverStatus, null);
    assert.equal(run.reason, "ETIMEDOUT");
  }
  return { shape: name, ...summary(run), terminalDimacsSha256: run.dimacsSha256 };
}

function checkRounds(run, wires, slots, seeds = []) {
  const tests = seeds.slice();
  for (const round of run.rounds) {
    const { vars, clauses } = normalized.dimensions(wires, slots, tests);
    assert.deepEqual([round.vars, round.clauses], [vars, clauses]);
    if (!Object.hasOwn(round, "counterexample")) continue;
    assert.equal(round.solverStatus, 10);
    assert.ok(!tests.includes(round.counterexample));
    tests.push(round.counterexample);
  }
  assert.deepEqual(tests, run.tests);
}

function summary(run) {
  return { status: run.status, reason: run.reason ?? null, rounds: run.rounds.length,
    terminalClauses: run.rounds.at(-1).clauses, lratBytes: run.lratBytes ?? null, peakBytes: run.cgroupPeakBytes };
}

function firstTrials() {
  return [["cold", 1], ["cold", 2], ["cold", 3], ["reuse", 3]].map(([arm, index]) => {
    const frozen = firstPlan.cases[index];
    const run = json(`solver-runs/first-${arm}-${index}.json`);
    for (const field of ["key", "wires", "slots", "prefix"]) assert.deepEqual(run[field], frozen[field]);
    assert.equal(run.seed.length, arm === "reuse" ? firstPlan.seeded.initialWords : 0);
    assert.ok(run.cgroupPeakBytes <= firstPlan.limits.memoryBytes);
    checkRounds(run, frozen.wires, frozen.slots, run.seed);
    if (index === 1) assert.equal(run.lratBytes, 7030430);
    else assert.equal(run.status, "unresolved");
    return { arm, wires: run.wires, expected: frozen.expected, seedWords: run.seed.length, ...summary(run) };
  });
}

const [mode, first, second, out] = process.argv.slice(2);
if (mode === "--sources") {
  console.log(JSON.stringify(sourceFor(first)));
} else if (mode === "--solve") {
  const group = Number(first);
  const variant = Number(second);
  assert.ok(plan.groups[group] && plan.prefixes[variant] && out);
  const query = { ...plan.groups[group], prefix: plan.prefixes[variant].prefix };
  const result = runCase(query, group === 2 ? plan.researchLimits : plan.knownLimits, { encoding: normalized, out });
  console.log(JSON.stringify(result, null, 2));
} else if (mode === undefined) {
  const receipt = scoreProof("first", "raw-three/receipt.json");
  const four = scoreProof("four", "four/receipt.json");
  const control = json("control.json");
  assert.deepEqual(control, { case: "symmetry-false-five", status: "rejected", failure: "kernel-reduction", packetProduced: false });
  const groups = plan.groups.map((group, index) => ({
    key: group.key, cases: plan.prefixes.map((_, variant) => loadRun(index, variant)),
  }));
  const raw = sourceFor("first");
  const metrics = json("metrics.json");
  assert.equal(metrics.first.sourceBytes, Buffer.byteLength(raw.solution));
  assert.equal(metrics.four.sourceBytes, Buffer.byteLength(sourceFor("four").solution));
  for (const measurement of Object.values(metrics)) {
    assert.ok(measurement.exportBytes <= 16 * 1024 * 1024);
    assert.ok(measurement.exportPeakBytes <= 1024 ** 3);
  }
  console.log(JSON.stringify({ status: "replayed", fixedFirst: { ...raw.work, receipt }, threePrefixes: { receipt: four },
    control, metrics, firstTrials: firstTrials(), groups, globalFourteen: "unresolved" }, null, 2));
} else {
  throw new Error("Use --sources CASE, --solve GROUP BRANCH OUTPUT, or omit arguments");
}
