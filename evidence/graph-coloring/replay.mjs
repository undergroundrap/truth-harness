import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring, coloringDimacs, prepareColoringProof } from "../../tools/graph-coloring-proof.mjs";
import { parseDimacs, parseRupLrat, sha256 } from "../../tools/rup-proof.mjs";

const read = name => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const frozen = read("plan.json");
assert.equal(sha256(frozen), "74e7d8ddf28fb90b5f498fe92de145bbd2c68605a1e210aeb979a7a26b26f49f");
const plan = JSON.parse(frozen);

function graph(name) {
  const query = plan.cases.find(candidate => candidate.key === `graph-coloring/${name}`);
  assert.ok(query, `Unknown frozen graph ${name}`);
  return query;
}

function withoutEdge(query) {
  const control = plan.controls.find(item => item.key === "graph-coloring/changed-edge");
  assert.equal(control.case, query.key);
  const [left, right] = control.remove;
  const edges = query.edges.filter(([u, v]) => u !== left || v !== right);
  assert.equal(edges.length, query.edges.length - 1);
  const changed = { ...query, edges };
  assert.ok(checkColoring(changed, control.witness));
  return changed;
}

function corruptLastHint(dimacs, lrat, source) {
  const cnf = parseDimacs(dimacs);
  const steps = parseRupLrat(lrat, cnf);
  const finalIndex = cnf.formula.length + steps.length - 1;
  const finalRow = /^(\d+)[\t ]+0[\t ]+\d+(?=[\t ])/mu;
  const corrupted = lrat.replace(finalRow, (_, id) => `${id} 0 ${id}`);
  assert.notEqual(corrupted, lrat);
  assert.throws(() => parseRupLrat(corrupted, cnf), /Unknown or deleted LRAT hint ID/u);
  const generated = source.replace(/(^def claimedSteps : List Step := .*⟨\[\], \[)\d+/mu,
    (_, start) => `${start}${finalIndex}`);
  assert.notEqual(generated, source);
  return generated;
}

function prepare(name) {
  const control = name === "changed-edge" || name === "corrupted-proof";
  const basedOn = control ? "moser-spindle" : name;
  const source = graph(basedOn);
  const dimacs = read(`${basedOn}/query.cnf`);
  const lrat = read(`${basedOn}/proof.lrat`);
  assert.equal(dimacs, coloringDimacs(source));
  const query = name === "changed-edge" ? withoutEdge(source) : source;
  const proof = prepareColoringProof(query, dimacs, lrat);
  if (name === "corrupted-proof") proof.solution = corruptLastHint(dimacs, lrat, proof.solution);
  return proof;
}

function solve(name, output) {
  const query = graph(name);
  const dimacs = coloringDimacs(query);
  const cnfPath = join(output, "query.cnf");
  const lratPath = join(output, "proof.lrat");
  writeFileSync(cnfPath, dimacs, { flag: "wx" });
  const began = process.hrtime.bigint();
  const result = spawnSync("timeout", ["--kill-after=5s", `${plan.limits.solverSeconds}s`, "cadical",
    "--plain", "--lrat", "--binary=false", cnfPath, lratPath], { encoding: "utf8" });
  if (result.error) throw result.error;
  writeFileSync(join(output, "solver.log"), result.stdout + result.stderr);
  const cgroupPeakBytes = Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8").trim());
  const measurement = { solverExit: result.status, signal: result.signal,
    milliseconds: Number(process.hrtime.bigint() - began) / 1e6, cgroupPeakBytes };
  writeFileSync(join(output, "solver-metrics.json"), JSON.stringify(measurement, null, 2) + "\n");
  assert.equal(result.status, 20);
  assert.match(result.stdout, /^s UNSATISFIABLE$/mu);
  const lrat = readFileSync(lratPath, "utf8");
  const steps = parseRupLrat(lrat, parseDimacs(dimacs));
  return { ...measurement, key: query.key, variables: query.vertices * query.colors,
    clauses: query.vertices + query.edges.length * query.colors, additions: steps.length,
    dimacsSha256: sha256(dimacs), lratSha256: sha256(lrat) };
}

function replay() {
  const cases = {};
  for (const query of plan.cases) {
    const name = query.key.split("/").at(-1);
    const proof = prepare(name);
    const receipt = JSON.parse(read(`${name}/receipt.json`));
    const { exportBytes } = JSON.parse(read(`${name}/proof-metrics.json`));
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.theorem, proof.theorem);
    assert.equal(receipt.challenge_sha256, sha256(proof.challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(proof.solution));
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.ok(exportBytes > 0 && exportBytes <= plan.limits.proofExportMiB * 1024 * 1024);
    const cnf = parseDimacs(read(`${name}/query.cnf`));
    const additions = parseRupLrat(read(`${name}/proof.lrat`), cnf).length;
    cases[name] = { key: query.key, role: query.role, vertices: query.vertices, edges: query.edges.length,
      chromaticNumber: query.colors + 1, excludedColors: query.colors, clauses: cnf.formula.length, additions,
      dimacsSha256: proof.dimacsSha256, lratSha256: proof.lratSha256, status: receipt.status,
      kernels: receipt.kernels, exportBytes };
  }
  const controls = JSON.parse(read("controls.json"));
  for (const control of controls) {
    const proof = prepare(control.key);
    assert.equal(control.stage, "lean-kernel-reduction");
    assert.equal(control.exit, 1);
    assert.equal(control.challengeSha256, sha256(proof.challenge));
    assert.equal(control.solutionSha256, sha256(proof.solution));
  }
  assert.deepEqual(controls.map(control => control.key), ["changed-edge", "corrupted-proof"]);
  return { status: "replayed", cases, controls };
}

const [mode, name, output] = process.argv.slice(2);
if (mode === undefined) {
  console.log(JSON.stringify(replay(), null, 2));
} else if (mode === "--solve" && name && output) {
  console.log(JSON.stringify(solve(name, output), null, 2));
} else if (mode === "--sources" && name && output) {
  const proof = prepare(name);
  writeFileSync(join(output, "challenge.lean"), proof.challenge, { flag: "wx" });
  writeFileSync(join(output, "solution.lean"), proof.solution, { flag: "wx" });
} else {
  throw new Error("Use no arguments to replay receipts, or use --solve or --sources with a case name and a fresh output directory");
}
