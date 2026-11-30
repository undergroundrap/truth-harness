import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareSubsetModules } from "../../../tools/sorting-network-subset-modules.mjs";
import { prepareSubsetSortingProof } from "../../../tools/sorting-network-subset-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const planBytes = read("subset-composition-plan.json");
assert.equal(sha256(planBytes), "f5b0fd2b665894ab01e0e17fb3a9101bdd493d28f09e51e2b1da1885a26433d0");
const plan = JSON.parse(planBytes);
const known = json("../frozen.json").cases.find(c => c.key === "sorting-network/published-14-size-51");
const query = json("forty/query.json");
assert.equal(query.key, plan.target);
assert.equal(query.wires, known.wires);
assert.deepEqual(query.prefix, known.layers.flat().slice(0, 40));
assert.equal(query.slots, 10);
const levels = json("forty/layers.json");
const witness = json("forty/witness-reduction.json");
const reverse = json("probes/minimize40-reverse.json");
const forward = json("probes/minimize40-forward.json");
assert.deepEqual(query.tests, reverse.tests);
assert.deepEqual(witness.beforeSizes, reverse.counts);
assert.deepEqual(witness.afterSizes, levels.map(layer => layer.length));
assert.equal(witness.afterWords, levels.flat().reduce((acc, row) => acc + row.length, 0));
for (const run of [reverse, forward]) {
  assert.equal(run.status, "sample-refuted");
  assert.equal(run.oldTests.length, 19);
  assert.equal(run.tests.length, 11);
}

function sourceBundle() {
  const split = { maxRows: 403 };
  const { modules: proof, ...info } = prepareSubsetModules(query, levels, split);
  const control = prepareSubsetModules(query, levels, { ...split, badComposition: true }).modules
    .find(m => m.name === "Bridge").source;
  assert.notEqual(control, proof.find(m => m.name === "Bridge").source);
  const modules = proof.map(({ name, imports, source }) => ({
    name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source),
  }));
  const badCompositionSha256 = sha256(control);
  const sourceSha256 = sha256(modules.map(m => `${m.name} ${m.sha256}\n`).join("") +
    `BridgeBad ${badCompositionSha256}\n`);
  return { proof, control, manifest: { target: query.key, ...info, modules, badCompositionSha256, sourceSha256 } };
}

const [mode, output] = process.argv.slice(2);
const bundle = sourceBundle();
if (mode === "--sources" && output) {
  for (const { name, source } of bundle.proof) writeFileSync(join(output, name + ".lean"), source, { flag: "wx" });
  writeFileSync(join(output, "BridgeBad.lean"), bundle.control, { flag: "wx" });
  writeFileSync(join(output, "modules.json"), JSON.stringify(bundle.manifest, null, 2) + "\n", { flag: "wx" });
} else if (mode === undefined) {
  const { manifest } = bundle;
  const checked = json("forty/receipt.json");
  assert.equal(checked.status, "components-replayed");
  assert.equal(checked.target, query.key);
  assert.equal(checked.sourceBytes, manifest.proofBytes);
  assert.equal(checked.sourceSha256, manifest.sourceSha256);
  assert.equal(checked.referencedTransitions, manifest.references);
  assert.equal(checked.componentCount, manifest.components.length);
  assert.deepEqual(Object.keys(checked.compiles), manifest.modules.map(m => m.name));
  assert.deepEqual(checked.components.map(({ name, theorem }) => [name, theorem]),
    manifest.components.map(({ module, theorem }) => [module, theorem]));

  function bounded(stage) {
    assert.equal(stage.exit, 0);
    assert.ok(stage.peakBytes <= plan.limits.memoryBytes);
    assert.ok(stage.milliseconds <= plan.limits.stageSeconds * 1000);
  }
  for (const compile of Object.values(checked.compiles)) bounded(compile);
  for (const piece of checked.components) {
    assert.ok(piece.exportBytes <= plan.limits.exportBytes);
    assert.deepEqual(Object.keys(piece.checks), ["export", "compare", "lean", "nanoda"]);
    for (const step of Object.values(piece.checks)) bounded(step);
    assert.match(piece.statementSha256, /^[a-f0-9]{64}$/u);
    assert.match(piece.solutionSha256, /^[a-f0-9]{64}$/u);
  }
  bounded(checked.combined.checks.export);
  bounded(checked.combined.checks.compare);
  assert.equal(checked.combined.theorem, "subset_bound");
  assert.equal(checked.combined.checks.lean.exit, 124);
  bounded(checked.combined.checks.nanoda);
  assert.equal(checked.invalidComposition.exit, 1);
  const monolithic = prepareSubsetSortingProof(query, levels);
  const probes = json("probes/resource-failures.json");
  assert.equal(probes.monolithic.sourceBytes, Buffer.byteLength(monolithic.solution));
  console.log(JSON.stringify({ status: "replayed", target: query.key, prefix: query.prefix.length, additionalSlots: query.slots,
    wordsBefore: witness.beforeWords, wordsAfter: witness.afterWords, sourceSha256: manifest.sourceSha256,
    transitionReferences: manifest.references, componentCount: checked.componentCount, kernels: ["lean", "nanoda"],
    combined: checked.combined, invalidComposition: checked.invalidComposition, globalFourteen: "unresolved", probes }, null, 2));
} else {
  throw new Error("Use --sources EMPTY_OUTPUT_DIRECTORY or omit arguments to compare evidence");
}
