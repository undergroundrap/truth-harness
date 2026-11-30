import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";
import { prepareNormalizedFormulaBundle } from "../../../tools/sorting-network-cnf-bundle.mjs";
import { prepareNormalizedRupBundle } from "../../../tools/sorting-network-rup-bundle.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const transfers = {
  nine: {
    wires: 9,
    fixed: 21,
    prior: "nine-21",
    dimacs: "9747e7c264b934d56e586aab3329c63ae6908c6c8c00ede4525ceb711a65585a",
    lrat: "d662efa28517e0ef18a38881faa6320414f9b202c7ea683aa297cf282ae2a9af",
    counts: [5248, 318, 685, 3277]
  },
  fourteen: {
    wires: 14,
    fixed: 47,
    prior: "fourteen-47",
    dimacs: "aa65d6762a5cb51c2b6e6328e6edcc3bd570e061934e5e6d349d871aa0f37bca",
    lrat: "25f476cf16bd3e1f5aeebb3f1ac2946206256c9ac440d77b03ca436c4d76a3c2",
    counts: [15535, 991, 1926, 11894]
  }
};

function caseInputs(key) {
  assert.ok(key === "five" || Object.hasOwn(transfers, key));
  const base = key === "five" ? "" : key + "/";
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
    const pin = transfers[key];
    const prior = `state-certificates/${pin.prior}/solver-run.json`;
    assert.equal(plan.priorSamples, `evidence/sorting-network/${prior}`);
    const frozen = json("../" + prior);
    const { layers } = json("../frozen.json").cases.find(c => c.key === plan.anchor);
    assert.equal(query.wires, pin.wires);
    assert.equal(query.slots, 3);
    assert.equal(plan.prefixComparators, pin.fixed);
    assert.equal(query.prefix.length, pin.fixed);
    assert.deepEqual(query.prefix, layers.flat().slice(0, plan.prefixComparators));
    assert.deepEqual(query.tests, frozen.tests);
    assert.equal(query.status, plan.cases[0].expected);
    assert.equal(sha256(dimacs), pin.dimacs);
    assert.equal(sha256(lrat), pin.lrat);
  }
  return { base, query, dimacs, lrat, plan };
}

function sources(lane, { query, dimacs, lrat, plan, base }, partitioned = false) {
  const certificate = { target: plan.target, ...(plan.certificate ?? plan) };
  if (partitioned) {
    assert.equal(base, "fourteen/");
    assert.equal(lane, "rup");
    const partition = json(base + "rup/partition-plan.json");
    assert.equal(partition.clausesPerRange, 512);
    certificate.baseSplitGroups = partition.baseSplitGroups;
  }
  const generated = lane === "formula" ? prepareNormalizedFormulaBundle(query, dimacs) :
    prepareNormalizedRupBundle(query, dimacs, lrat, certificate);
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

function checkJoined(record, goal, limits) {
  if (record.accepted) {
    receiptMatches(record, goal, limits);
  } else {
    assert.equal(record.name, goal.module);
    assert.equal(record.theorem, goal.theorem);
    assert.equal(record.accepted, false);
    assert.ok(record.exportBytes > limits.exportBytes);
    assert.deepEqual(Object.keys(record.checks), ["export"]);
    bounded(record.checks.export, limits, 1);
  }
}

function replayUpperControl(inputs) {
  const { base, plan, query } = inputs;
  const control = json(base + "case/upper-control.json");
  assert.equal(control.status, plan.cases[1].expected);
  assert.equal(control.slots, 4);
  assert.deepEqual(control.prefix, query.prefix);
  assert.equal(control.tail.length, 4);
  assert.deepEqual(checkSortingNetwork(query.wires, [...control.prefix, ...control.tail]), control.checked);
  assert.equal(control.checked.sorts, true);
  return control.checked;
}

function score(key) {
  const inputs = caseInputs(key);
  const { base, plan } = inputs;
  const formula = sources("formula", inputs).manifest;
  const rup = sources("rup", inputs).manifest;
  assert.equal(formula.dimacsSha256, rup.dimacsSha256);
  const expected = key === "five" ? [6487, 4085, 4972, 136298] : transfers[key].counts;
  assert.deepEqual([rup.inputClauses, rup.retainedSteps, rup.originalSteps, rup.retainedHints], expected);
  const exact = json(base + "formula/receipt.json");
  componentsMatch(exact, formula, plan.limits);
  receiptMatches(exact.combined, formula.goal, plan.limits);
  if (key === "fourteen") {
    const failure = json(base + "rup/original-base-limit.json");
    assert.equal(failure.module, "Base7");
    assert.equal(failure.stage, "compile");
    assert.equal(failure.peakBytes, plan.limits.memoryBytes);
    assert.equal(failure.exit, 137);
    const repaired = sources("rup", inputs, true).manifest;
    const batch = json(base + "rup/components.json");
    const combined = json(base + "rup/combined.json");
    assert.equal(repaired.dimacsSha256, rup.dimacsSha256);
    assert.equal(repaired.lratSha256, rup.lratSha256);
    componentsMatch(batch, repaired, plan.limits);
    checkJoined(combined, repaired.goal, plan.limits);
    const minimized = json(base + "rup/minimized-export-limit.json");
    const winner = json(base + "witness-observations.json").winner;
    assert.equal(minimized.witnessMask, winner.mask);
    assert.deepEqual(minimized.binaryTests, winner.initialTests);
    assert.equal(minimized.lratBytes, winner.lratBytes);
    assert.equal(minimized.combined.accepted, false);
    checkJoined(minimized.combined, repaired.goal, plan.limits);
    return { status: combined.accepted ? "replayed" : "components-replayed", target: plan.target, dimacsSha256: rup.dimacsSha256,
      lratSha256: rup.lratSha256, inputClauses: rup.inputClauses, variables: rup.variables, formula: exact.combined,
      retainedSteps: rup.retainedSteps, retainedHints: rup.retainedHints, originalRupFailure: failure,
      chronologicalComponents: repaired.components.length, proofBytes: repaired.proofBytes, combined, minimized,
      upperControl: replayUpperControl(inputs) };
  }
  const batch = json(base + "rup/components.json");
  componentsMatch(batch, rup, plan.limits);
  const combined = json(base + "rup/combined.json");
  if (key === "five") {
    assert.equal(combined.accepted, false);
    checkJoined(combined, rup.goal, plan.limits);
  } else {
    receiptMatches(combined, rup.goal, plan.limits);
    replayUpperControl(inputs);
  }
  return { status: combined.accepted ? "replayed" : "components-replayed", target: plan.target,
    dimacsSha256: rup.dimacsSha256, lratSha256: rup.lratSha256, inputClauses: rup.inputClauses, variables: rup.variables,
    originalSteps: rup.originalSteps, retainedSteps: rup.retainedSteps, retainedHints: rup.retainedHints,
    chronologicalComponents: rup.components.length, proofBytes: rup.proofBytes, formula: exact.combined,
    combined, invalidControl: batch.invalidControl };
}

const [mode, output, key = "five"] = process.argv.slice(2);
if (["--formula-sources", "--rup-sources", "--partitioned-rup-sources"].includes(mode) && output) {
  const lane = mode === "--formula-sources" ? "formula" : "rup";
  const { proof, control, manifest } = sources(lane, caseInputs(key), mode === "--partitioned-rup-sources");
  for (const { name, source } of proof) writeFileSync(join(output, name + ".lean"), source, { flag: "wx" });
  writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
} else if (mode === undefined) {
  console.log(JSON.stringify({ ...score("five"), globalFourteen: "unresolved", transferNine: score("nine"),
    transferFourteen: score("fourteen") }, null, 2));
} else {
  throw new Error("Choose a source mode with an output and case, or omit options to compare evidence");
}
