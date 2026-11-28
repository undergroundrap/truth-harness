import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const schema = "truth-harness.lean-weighted-path-check.v0";
const fixture = "/opt/weighted-path-proof";
const leanVersion = "4.36.0";
const theorems = ["weighted_path_certificate_sound", "unranked_zero_cycle_counterexample", "reachable_zero_cycle_certified"];
const permittedAxioms = ["propext"];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const report = value => process.stdout.write(JSON.stringify({ schema_version: schema, ...value }, null, 2) + "\n");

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

function check(solution, source = solution) {
  const work = mkdtempSync(join(tmpdir(), "truth-harness-weighted-path-"));
  try {
    for (const file of ["lakefile.toml", "WeightedModel.lean", "Challenge.lean"]) {
      copyFileSync(join(fixture, file), join(work, file));
    }
    copyFileSync(join(fixture, `${source}.lean`), join(work, `${solution}.lean`));
    const config = JSON.stringify({ challenge_module: "Challenge", solution_module: solution,
      theorem_names: theorems, permitted_axioms: permittedAxioms,
      external_kernels: { nanoda: ["/opt/lean/bin/nanoda_bin"] } }) + "\n";
    const inputs = ["Challenge.lean", "WeightedModel.lean", `${solution}.lean`, "lakefile.toml"];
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
  assert.ok(args.length === 0 || (args.length === 1 && args[0] === "--self-test"),
    "Expected no arguments or --self-test");
  assert.ok(process.platform === "linux" && process.getuid() !== 0, "Use the non-root offline Docker pilot");
  const version = run(fixture, "lean", ["--version"]);
  requireSuccess(version);
  assert.match(version.diagnostic, /^Lean \(version 4\.36\.0,/);
  const positive = check("Solution");
  requireSuccess(positive);
  for (const kernel of ["Lean default", "nanoda"]) {
    assert.ok(positive.stdout.split(/\r?\n/).includes(`${kernel} kernel accepts the solution`),
      `Missing ${kernel} acceptance`);
  }
  const tests = {};
  if (args.length) {
    const different = check("DifferentStatement");
    requireRejection(different, theorems.map(name => `error: Challenge and solution theorem statement do not match: '${name}'`));
    tests.different_statement = { status: "rejected", reason: "statement_mismatch",
      candidate_sha256: different.input_sha256["DifferentStatement.lean"],
      comparator_config_sha256: different.comparator_config_sha256 };
    const unfinished = check("Unfinished", "Challenge");
    requireRejection(unfinished, ["error: Illegal axiom detected: 'sorryAx'"]);
    tests.unfinished_proof = { status: "rejected", reason: "forbidden_axiom",
      candidate_sha256: unfinished.input_sha256["Unfinished.lean"],
      comparator_config_sha256: unfinished.comparator_config_sha256 };
  }
  report({ status: "accepted", trust: "proved", proof_checker_backed: true, theorems,
    lean_version: leanVersion, checker: "lake comparator", kernels: ["lean", "nanoda"],
    evidence_scope: "bundled-lean-nonnegative-integer-weight-distance-certificate",
    permitted_axioms: permittedAxioms, input_sha256: positive.input_sha256,
    comparator_config_sha256: positive.comparator_config_sha256,
    ...(args.length ? { negative_controls: tests } : {}),
    limitations: ["Only the bundled mathematical statements were checked; no runtime certificate checker or producer was verified.",
      "Natural-number weights only, including zero; negative, fractional, and machine-arithmetic weights are outside the model.",
      "Offline Docker runtime settings are required but are not attested by this receipt.",
      "Standalone theorem receipt; not admissible to the general workspace proof gate."] });
} catch (error) {
  report({ status: "unverified", trust: "unverified", proof_checker_backed: false, error: error.message });
  process.exitCode = 2;
}
