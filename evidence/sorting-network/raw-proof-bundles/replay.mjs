import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { prepareNormalizedFormulaBundle } from "../../../tools/sorting-network-cnf-bundle.mjs";
import { prepareNormalizedRupBundle } from "../../../tools/sorting-network-rup-bundle.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));

function caseInputs(key) {
  assert.ok(key === "five" || key === "nine");
  const base = key === "five" ? "" : "nine/";
  const plan = json(base + "proof-plan.json");
  const query = json(base + "case/result.json");
  const dimacs = read(base + "case/query.cnf");
  const lrat = read(base + "case/proof.lrat");
  if (key === "five") {
    const prior = json("../prefix-symmetry/solver-runs/1-2.json");
    assert.deepEqual([query.wires, query.slots, query.prefix], [5, 6, [[0, 2], [1, 2]]]);
    assert.deepEqual(query.tests, prior.tests);
    assert.equal(query.shape, "shared-high");
    assert.equal(sha256(dimacs), prior.dimacsSha256);
    assert.equal(sha256(lrat), prior.lratSha256);
  } else {
    assert.equal(plan.priorSamples, "evidence/sorting-network/state-certificates/nine-21/solver-run.json");
    const frozen = json("../state-certificates/nine-21/solver-run.json");
    const { layers } = json("../frozen.json").cases.find(c => c.key === plan.anchor);
    assert.equal(query.wires, 9);
    assert.equal(query.slots, 3);
    assert.equal(query.prefix.length, plan.prefixComparators);
    assert.deepEqual(query.prefix, layers.flat().slice(0, plan.prefixComparators));
    assert.deepEqual(query.tests, frozen.tests);
    assert.equal(query.status, plan.cases[0].expected);
    assert.equal(sha256(dimacs), "9747e7c264b934d56e586aab3329c63ae6908c6c8c00ede4525ceb711a65585a");
    assert.equal(sha256(lrat), "d662efa28517e0ef18a38881faa6320414f9b202c7ea683aa297cf282ae2a9af");
  }
  return { base, query, dimacs, lrat, plan };
}

function sources(lane, { query, dimacs, lrat, plan }) {
  const generated = lane === "formula" ? prepareNormalizedFormulaBundle(query, dimacs) :
    prepareNormalizedRupBundle(query, dimacs, lrat, { target: plan.target, ...(plan.certificate ?? plan) });
  const { control, modules: proof, ...meta } = generated;
  const modules = proof.map(({ source: _source, ...definition }) => definition);
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(modules.map(m => `${m.name} ${m.sha256}\n`).join("") + `BridgeBad ${badCompositionSha256}\n`);
  return { proof, control, manifest: { ...meta, target: plan.target, modules, badCompositionSha256, sourceSha256 } };
}

function bounded(detail, limits, expectedExit) {
  assert.equal(detail.exit, expectedExit);
  assert.ok(Number.isSafeInteger(detail.peakBytes) && detail.peakBytes <= limits.memoryBytes);
  assert.ok(Number.isSafeInteger(detail.milliseconds) && detail.milliseconds <= limits.stageSeconds * 1000);
}

function receiptMatches(record, goal, limits) {
  assert.equal(record.name, goal.module);
  assert.equal(record.theorem, goal.theorem);
  assert.ok(record.accepted && record.exportBytes <= limits.exportBytes);
  assert.match(record.exportSha256, /^[a-f0-9]{64}$/u);
  assert.match(record.referenceSha256, /^[a-f0-9]{64}$/u);
  assert.deepEqual(Object.keys(record.checks), ["export", "compare", "lean", "nanoda"]);
  for (const detail of Object.values(record.checks)) bounded(detail, limits, 0);
}

function componentsMatch(record, manifest, limits) {
  assert.equal(record.sourceSha256, manifest.sourceSha256);
  assert.equal(record.sourceBytes, manifest.proofBytes);
  assert.equal(record.components.length, manifest.components.length);
  for (const [i, component] of manifest.components.entries()) receiptMatches(record.components[i], component, limits);
  bounded(record.invalidControl, limits, 1);
}

function score(key) {
  const inputs = caseInputs(key);
  const { base, plan } = inputs;
  const formula = sources("formula", inputs).manifest;
  const rup = sources("rup", inputs).manifest;
  assert.equal(formula.dimacsSha256, rup.dimacsSha256);
  const expected = key === "five" ? [6487, 4085, 4972, 136298] : [5248, 318, 685, 3277];
  assert.deepEqual([rup.inputClauses, rup.retainedSteps, rup.originalSteps, rup.retainedHints], expected);
  const exact = json(base + "formula/receipt.json");
  componentsMatch(exact, formula, plan.limits);
  receiptMatches(exact.combined, formula.goal, plan.limits);
  const batch = json(base + "rup/components.json");
  componentsMatch(batch, rup, plan.limits);
  const combined = json(base + "rup/combined.json");
  if (key === "five") {
    assert.equal(combined.name, rup.goal.module);
    assert.equal(combined.theorem, rup.goal.theorem);
    assert.equal(combined.accepted, false);
    assert.ok(combined.exportBytes > plan.limits.exportBytes);
    assert.deepEqual(Object.keys(combined.checks), ["export"]);
    bounded(combined.checks.export, plan.limits, 1);
  } else {
    receiptMatches(combined, rup.goal, plan.limits);
    const control = json(base + "case/upper-control.json");
    assert.equal(control.status, plan.cases[1].expected);
    assert.equal(control.slots, 4);
    assert.deepEqual(control.prefix, inputs.query.prefix);
    assert.equal(control.tail.length, 4);
    assert.deepEqual(checkSortingNetwork(9, [...control.prefix, ...control.tail]), control.checked);
    assert.equal(control.checked.sorts, true);
  }
  return { status: combined.accepted ? "replayed" : "components-replayed", target: plan.target,
    dimacsSha256: rup.dimacsSha256, lratSha256: rup.lratSha256, inputClauses: rup.inputClauses, variables: rup.variables,
    originalSteps: rup.originalSteps, retainedSteps: rup.retainedSteps, retainedHints: rup.retainedHints,
    chronologicalComponents: rup.components.length, proofBytes: rup.proofBytes, formula: exact.combined,
    combined, invalidControl: batch.invalidControl };
}

const [mode, output, key = "five"] = process.argv.slice(2);
if ((mode === "--formula-sources" || mode === "--rup-sources") && output) {
  const { proof, control, manifest } = sources(mode === "--formula-sources" ? "formula" : "rup", caseInputs(key));
  for (const { name, source } of proof) writeFileSync(join(output, name + ".lean"), source, { flag: "wx" });
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
} else if (mode === undefined) {
  console.log(JSON.stringify({ ...score("five"), globalFourteen: "unresolved", transferNine: score("nine") }, null, 2));
} else {
  throw new Error("Choose --formula-sources or --rup-sources with an output and optional case, or omit options to compare evidence");
}
