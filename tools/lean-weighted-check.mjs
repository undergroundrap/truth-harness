import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const weighted = {
  schema: "truth-harness.lean-weighted-path-check.v0",
  fixture: "/opt/weighted-path-proof",
  theorems: ["weighted_path_certificate_sound", "unranked_zero_cycle_counterexample", "reachable_zero_cycle_certified"],
  models: ["WeightedModel.lean"],
  scope: "bundled-lean-nonnegative-integer-weight-distance-certificate",
  limitations: ["Only the bundled mathematical statements were checked; no runtime certificate checker or producer was verified.",
    "Natural-number weights only, including zero; negative, fractional, and machine-arithmetic weights are outside the model."],
};
const automata = {
  schema: "truth-harness.lean-automata-cost-check.v0",
  fixture: "/opt/automata-cost-proof",
  theorems: ["word_walk_cost_iff", "least_cost_distinguishing_word", "no_distinguishing_word_of_unreachable_mismatches"],
  models: ["WeightedModel.lean", "WeightedSoundness.lean", "AutomataCostModel.lean"],
  scope: "bundled-lean-deterministic-automata-least-cost-distinguishing-word",
  limitations: ["The theorem covers the mathematical model, not a runtime automaton encoder, producer, or certificate checker.",
    "Total deterministic symbol transitions with natural-number fees; no epsilon moves or negative costs."],
};
const assignment = {
  schema: "truth-harness.lean-assignment-check.v0",
  fixture: "/opt/assignment-proof",
  theorems: ["assignment_potentials_lower_bound", "assignment_tight_certificate_sound"],
  models: ["AssignmentModel.lean"],
  scope: "bundled-lean-exact-assignment-optimality",
  limitations: ["The theorem covers finite one-to-one assignments with signed integer costs.",
    "No runtime certificate checker, solver, or infeasibility claim was verified."],
};
const hall = {
  schema: "truth-harness.lean-assignment-infeasibility-check.v0",
  fixture: "/opt/assignment-infeasibility-proof",
  theorems: ["assignment_hall_witness_sound"],
  models: ["AssignmentModel.lean"],
  scope: "bundled-lean-assignment-infeasibility",
  limitations: ["A deficient row subset rules out a feasible assignment in the finite model.",
    "No runtime certificate checker, witness generator, or converse theorem was verified."],
};
const presets = new Map([
  ["--automata-cost", automata], ["--assignment", assignment], ["--assignment-infeasibility", hall],
]);
let preset = weighted;
const leanVersion = "4.36.0";
const permittedAxioms = ["propext"];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const report = value => process.stdout.write(JSON.stringify({ schema_version: preset.schema, ...value }, null, 2) + "\n");

function run(cwd, program, args) {
  const child = spawnSync(`/opt/lean/bin/${program}`, args, {
    cwd, encoding: "utf8", timeout: 30000, killSignal: "SIGKILL", maxBuffer: 64 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (child.error) throw child.error;
  const diagnostic = [child.stdout, child.stderr].filter(Boolean).join("\n").trim();
  return { status: child.status, stdout: child.stdout, stderr: child.stderr, diagnostic };
}

function requireSuccess({ status, diagnostic }) {
  assert.equal(status, 0, diagnostic || "Lean command did not complete successfully");
}

function check({ fixture, models, theorems }, solution, source = solution) {
  const work = mkdtempSync(join(tmpdir(), "truth-harness-weighted-path-"));
  try {
    for (const file of ["lakefile.toml", ...models, "Challenge.lean"]) {
      copyFileSync(join(fixture, file), join(work, file));
    }
    copyFileSync(join(fixture, `${source}.lean`), join(work, `${solution}.lean`));
    const config = JSON.stringify({ challenge_module: "Challenge", solution_module: solution,
      theorem_names: theorems, permitted_axioms: permittedAxioms,
      external_kernels: { nanoda: ["/opt/lean/bin/nanoda_bin"] } }) + "\n";
    const inputs = ["Challenge.lean", ...models, `${solution}.lean`, "lakefile.toml"];
    const hashes = Object.fromEntries(inputs.map(file => [file, sha256(readFileSync(join(work, file)))]));
    writeFileSync(join(work, "comparator.json"), config, { flag: "wx" });
    requireSuccess(run(work, "lake", ["update"]));
    // The offline read-only Docker launch isolates these fixed fixtures, not arbitrary sources.
    const verdict = run(work, "lake", ["comparator", "--inadvisably-no-sandbox"]);
    return { ...verdict, input_sha256: hashes, comparator_config_sha256: sha256(config) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function requireRejection(verdict, expectedErrors) {
  assert.equal(verdict.status, 1, verdict.diagnostic);
  const lines = verdict.stderr.split(/\r?\n/);
  assert.ok(expectedErrors.some(error => lines.includes(error)), verdict.diagnostic);
}

try {
  const args = process.argv.slice(2);
  const modes = args.filter(arg => presets.has(arg));
  assert.ok(modes.length <= 1 && args.every(arg => presets.has(arg) || arg === "--self-test")
    && new Set(args).size === args.length, "Expected one optional proof mode and/or --self-test");
  preset = presets.get(modes[0]) ?? weighted;
  const selfTest = args.includes("--self-test");
  const { fixture, theorems } = preset;
  assert.ok(process.platform === "linux" && process.getuid() !== 0, "Use the non-root offline Docker pilot");
  const version = run(fixture, "lean", ["--version"]);
  requireSuccess(version);
  assert.match(version.diagnostic, /^Lean \(version 4\.36\.0,/);
  const positive = check(preset, "Solution");
  requireSuccess(positive);
  for (const kernel of ["Lean default", "nanoda"]) {
    assert.ok(positive.stdout.split(/\r?\n/).includes(`${kernel} kernel accepts the solution`),
      `Missing ${kernel} acceptance`);
  }
  const tests = {};
  if (selfTest) {
    const different = check(preset, "DifferentStatement");
    requireRejection(different, theorems.map(name => `error: Challenge and solution theorem statement do not match: '${name}'`));
    tests.different_statement = { status: "rejected", reason: "statement_mismatch",
      candidate_sha256: different.input_sha256["DifferentStatement.lean"],
      comparator_config_sha256: different.comparator_config_sha256 };
    const unfinished = check(preset, "Unfinished", "Challenge");
    requireRejection(unfinished, ["error: Illegal axiom detected: 'sorryAx'"]);
    tests.unfinished_proof = { status: "rejected", reason: "forbidden_axiom",
      candidate_sha256: unfinished.input_sha256["Unfinished.lean"],
      comparator_config_sha256: unfinished.comparator_config_sha256 };
  }
  report({ status: "accepted", trust: "proved", proof_checker_backed: true, theorems,
    lean_version: leanVersion, checker: "lake comparator", kernels: ["lean", "nanoda"],
    evidence_scope: preset.scope,
    permitted_axioms: permittedAxioms, input_sha256: positive.input_sha256,
    comparator_config_sha256: positive.comparator_config_sha256,
    ...(selfTest ? { negative_controls: tests } : {}),
    limitations: [...preset.limitations,
      "Offline Docker runtime settings are required but are not attested by this receipt.",
      "Standalone theorem receipt; not admissible to the general workspace proof gate."] });
} catch (error) {
  report({ status: "unverified", trust: "unverified", proof_checker_backed: false, error: error.message });
  process.exitCode = 2;
}
