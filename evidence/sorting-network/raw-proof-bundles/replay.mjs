import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareNormalizedFormulaBundle } from "../../../tools/sorting-network-cnf-bundle.mjs";
import { prepareNormalizedRupBundle } from "../../../tools/sorting-network-rup-bundle.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const query = json("case/result.json");
const dimacs = read("case/query.cnf");
const lrat = read("case/proof.lrat");
const prior = json("../prefix-symmetry/solver-runs/1-2.json");
assert.deepEqual([query.wires, query.slots, query.prefix], [5, 6, [[0, 2], [1, 2]]]);
assert.deepEqual(query.tests, prior.tests);
assert.equal(query.shape, "shared-high");
assert.equal(sha256(dimacs), prior.dimacsSha256);
assert.equal(sha256(lrat), prior.lratSha256);
const plan = json("proof-plan.json");

function sources(lane) {
  const generated = lane === "formula" ? prepareNormalizedFormulaBundle(query, dimacs) :
    prepareNormalizedRupBundle(query, dimacs, lrat, plan);
  const { control, modules: proof, ...meta } = generated;
  const modules = proof.map(({ source: _source, ...definition }) => definition);
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(modules.map(m => `${m.name} ${m.sha256}\n`).join("") + `BridgeBad ${badCompositionSha256}\n`);
  return { proof, control, manifest: { ...meta, target: plan.target, modules, badCompositionSha256, sourceSha256 } };
}

function bounded(detail) {
  assert.equal(detail.exit, 0);
  assert.ok(Number.isSafeInteger(detail.peakBytes) && detail.peakBytes <= plan.limits.memoryBytes);
  assert.ok(Number.isSafeInteger(detail.milliseconds) && detail.milliseconds <= plan.limits.stageSeconds * 1000);
}

function rejectedControl(detail) {
  assert.equal(detail.exit, 1);
  bounded({ ...detail, exit: 0 });
}

function receiptMatches(record, goal) {
  assert.equal(record.name, goal.module);
  assert.equal(record.theorem, goal.theorem);
  assert.ok(record.accepted && record.exportBytes <= plan.limits.exportBytes);
  assert.match(record.exportSha256, /^[a-f0-9]{64}$/u);
  assert.match(record.referenceSha256, /^[a-f0-9]{64}$/u);
  assert.deepEqual(Object.keys(record.checks), ["export", "compare", "lean", "nanoda"]);
  for (const detail of Object.values(record.checks)) bounded(detail);
}

const [mode, output] = process.argv.slice(2);
if ((mode === "--formula-sources" || mode === "--rup-sources") && output) {
  const { proof, control, manifest } = sources(mode === "--formula-sources" ? "formula" : "rup");
  for (const { name, source } of proof) writeFileSync(join(output, name + ".lean"), source, { flag: "wx" });
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
} else if (mode === undefined) {
  const formula = sources("formula").manifest;
  const rup = sources("rup").manifest;
  assert.equal(formula.dimacsSha256, rup.dimacsSha256);
  assert.equal(rup.inputClauses, 6487);
  assert.equal(rup.retainedSteps, 4085);
  assert.equal(rup.originalSteps, 4972);
  assert.equal(rup.retainedHints, 136298);
  const exact = json("formula/receipt.json");
  assert.equal(exact.sourceSha256, formula.sourceSha256);
  receiptMatches(exact.combined, formula.goal);
  assert.equal(exact.components.length, formula.components.length);
  for (const [i, component] of formula.components.entries()) receiptMatches(exact.components[i], component);
  rejectedControl(exact.invalidControl);
  const batch = json("rup/components.json");
  assert.equal(batch.sourceSha256, rup.sourceSha256);
  assert.equal(batch.sourceBytes, rup.proofBytes);
  assert.equal(batch.components.length, rup.components.length);
  for (const [i, component] of rup.components.entries()) receiptMatches(batch.components[i], component);
  rejectedControl(batch.invalidControl);
  const combined = json("rup/combined.json");
  assert.equal(combined.name, rup.goal.module);
  assert.equal(combined.theorem, rup.goal.theorem);
  assert.equal(combined.accepted, false);
  assert.ok(combined.exportBytes > plan.limits.exportBytes);
  assert.deepEqual(Object.keys(combined.checks), ["export"]);
  rejectedControl(combined.checks.export);
  const latest = { status: "components-replayed", target: plan.target, dimacsSha256: rup.dimacsSha256, lratSha256: rup.lratSha256,
    inputClauses: rup.inputClauses, variables: rup.variables, originalSteps: rup.originalSteps, retainedSteps: rup.retainedSteps,
    retainedHints: rup.retainedHints, chronologicalComponents: rup.components.length, proofBytes: rup.proofBytes,
    formula: exact.combined, combined, invalidControl: batch.invalidControl, globalFourteen: "unresolved" };
  console.log(JSON.stringify(latest, null, 2));
} else {
  throw new Error("Choose --formula-sources, --rup-sources, or omit options to compare evidence");
}
