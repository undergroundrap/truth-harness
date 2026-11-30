import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { preparePackedSubsetModules } from "../../../tools/sorting-network-packed-subset.mjs";
import { projectedLayers } from "../subset-bounds/search.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const frozen = read("plan.json");
assert.equal(sha256(frozen), "8f2a365242f80c199b9dde45e2888d40bb1b4fa81e221e0ec3de69690e633399");
const plan = JSON.parse(frozen);
const target = json("thirty-eight/query.json");
const layers = json("thirty-eight/layers.json");
const known = json("../frozen.json").cases.find(c => c.key === "sorting-network/published-14-size-51");
assert.equal(target.key, "sorting-network/open-14-size-50-prefix-38");
assert.equal(target.wires, known.wires);
assert.deepEqual(target.prefix, known.layers.flat().slice(0, 38));
assert.equal(target.slots, 12);

function sources() {
  const generated = preparePackedSubsetModules(target, layers, plan);
  assert.equal(generated.target, target.key);
  const controlBytes = read("thirty-eight/negative-plan.json");
  assert.equal(sha256(controlBytes), "35da9def68d9ffb4f673dbb31a9db74eec3f0f2a254e431064a3c7f302dcc726");
  const control = JSON.parse(controlBytes);
  const initialModule = generated.modules.find(m => m.name === "Layer0").source;
  const literal = /packedTable% 14 4 0 1 (0x[a-f0-9]+)/u.exec(initialModule);
  assert.ok(literal);
  const payload = BigInt(literal[1]);
  const size = payload & 31n;
  const offset = 12n + size * 14n;
  assert.equal(Number((payload >> offset) & 15n), control.original);
  assert.equal(control.replacement, layers[1].length);
  const changed = (payload & ~(15n << offset)) | (BigInt(control.replacement) << offset);
  return envelope(generated, corruptedInitial(initialModule, literal[1], changed, 14));
}

function corruptedInitial(source, literal, changed, wires) {
  const badTable = source.replace("def layer0 ", "def badLayer0 ").replace(literal, "0x" + changed.toString(16));
  return "import Layer1\n" + badTable + `
theorem badFragmentAccepts : tabCheck ${wires} layer1 badLayer0 = true := by decide +kernel
`;
}

function envelope(generated, negative) {
  const { modules: proof, ...metadata } = generated;
  const modules = proof.map(({ source: _source, ...details }) => details);
  const badCompositionSha256 = sha256(negative);
  const sourceSha256 = sha256(modules.map(m => `${m.name} ${m.sha256}\n`).join("") + `BridgeBad ${badCompositionSha256}\n`);
  return { proof, negative, manifest: { ...metadata, modules, badCompositionSha256, sourceSha256 } };
}

function fiveSources() {
  const planBytes = read("five/projected-plan.json");
  assert.equal(sha256(planBytes), "03bb296ba9b977d89830f1bc7f6dd2132b4f023f93efbec6d2a59b1a3b18c2cd");
  const query = json("../output-sets/cases/0-sets.json");
  const projected = projectedLayers(5, json("../subset-bounds/five/layers.json"));
  const generated = preparePackedSubsetModules(query, projected, JSON.parse(planBytes));
  const initial = generated.modules.find(m => m.name === "Layer0").source;
  const literal = /packedTable% 5 (\d+) 0 1 (0x[a-f0-9]+)/u.exec(initial);
  assert.ok(literal);
  const bits = BigInt(literal[1]);
  const payload = BigInt(literal[2]);
  const refs = (payload >> 5n) & 127n;
  const offset = 12n + 5n * (payload & 31n);
  const header = (payload & ((1n << offset) - 1n)) - (1n << 5n);
  assert.ok(refs > 0n);
  const changed = header | ((payload >> (offset + bits)) << offset);
  return envelope(generated, corruptedInitial(initial, literal[2], changed, 5));
}

function checkTransfer() {
  const trials = [];
  for (const prefix of [36, 38]) {
    const fixture = json(`transfer/plan-${prefix}.json`);
    for (const arm of fixture.starts) {
      const data = json(`transfer/${prefix}-${arm}.json`);
      const seed = arm === "cold" ? [] : arm === "near-miss" ?
        json("../deep-neighborhood/beam-counterexamples.json").failedWords :
        prefix === 38 ? json("../composed-bounds/forty/query.json").tests : target.tests;
      assert.deepEqual(data.prefix, known.layers.flat().slice(0, prefix));
      assert.deepEqual(data.initialTests, seed);
      assert.equal(data.slots, 50 - prefix);
      assert.equal(data.variant, arm);
      assert.ok(data.rounds.length <= fixture.limits.rounds);
      assert.ok(data.transitions <= fixture.limits.transitions);
      assert.ok(data.subsetChecks <= fixture.limits.subsetChecks);
      assert.ok(data.cgroupPeakBytes <= fixture.limits.memoryBytes);
      assert.deepEqual(data.tests, [...seed, ...data.rounds.flatMap(r => r.counterexample === undefined ? [] : [r.counterexample])]);
      assert.equal(new Set(data.tests).size, data.tests.length);
      assert.equal(data.status, prefix === 38 && arm !== "cold" ? "sample-refuted" : "unresolved");
      trials.push({ prefix, arm, status: data.status, rounds: data.rounds.length, tests: data.tests.length,
        transitions: data.transitions, subsetChecks: data.subsetChecks, peakBytes: data.cgroupPeakBytes });
    }
  }
  return trials;
}

const [mode, output] = process.argv.slice(2);
const { proof, negative, manifest } = mode === "--five-sources" ? fiveSources() : sources();
if (["--sources", "--five-sources"].includes(mode) && output) {
  for (const { name, source } of proof) writeFileSync(join(output, name + ".lean"), source, { flag: "wx" });
  writeFileSync(join(output, "BridgeBad.lean"), negative, { flag: "wx" });
  writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
} else if (mode === undefined) {
  const receipt = json("thirty-eight/component-replays.json");
  assert.equal(receipt.sourceSha256, manifest.sourceSha256);
  assert.equal(receipt.sourceBytes, manifest.proofBytes);
  assert.equal(receipt.components.length, manifest.components.length);
  assert.deepEqual(receipt.components.map(({ name, theorem }) => [name, theorem]),
    manifest.components.map(({ module, theorem }) => [module, theorem]));
  let maxBytes = 0;
  let maxPeak = 0;
  let maxMillis = 0;
  for (const item of receipt.components) {
    assert.ok(item.accepted);
    assert.ok(item.exportBytes <= plan.limits.exportBytes);
    assert.deepEqual(Object.keys(item.checks), ["export", "compare", "lean", "nanoda"]);
    assert.match(item.exportSha256, /^[a-f0-9]{64}$/u);
    assert.match(item.referenceSha256, /^[a-f0-9]{64}$/u);
    maxBytes = Math.max(maxBytes, item.exportBytes);
    for (const result of Object.values(item.checks)) {
      assert.equal(result.exit, 0);
      assert.ok(result.peakBytes <= plan.limits.memoryBytes);
      assert.ok(result.milliseconds <= plan.limits.seconds * 1000);
      maxPeak = Math.max(maxPeak, result.peakBytes);
      maxMillis = Math.max(maxMillis, result.milliseconds);
    }
  }
  const compression = json("thirty-eight/witness-reduction.json");
  assert.deepEqual(compression.afterSizes, layers.map(l => l.length));
  assert.equal(compression.afterWords, layers.flat().reduce((n, row) => n + row.length, 0));
  const combined = json("thirty-eight/combined.json");
  assert.ok(!combined.accepted && combined.exportBytes > plan.limits.exportBytes);
  assert.equal(receipt.invalidControl.exit, 1);
  const transferProof = fiveSources().manifest;
  const five = json("five/receipt.json");
  assert.ok(five.accepted && five.exportBytes <= plan.limits.exportBytes);
  assert.deepEqual(Object.keys(five.checks), ["export", "compare", "lean", "nanoda"]);
  assert.ok(Object.values(five.checks).every(c => c.exit === 0 &&
    c.milliseconds <= plan.limits.seconds * 1000 && c.peakBytes <= plan.limits.memoryBytes));
  console.log(JSON.stringify({ status: "replayed", target: target.key, kernels: ["lean", "nanoda"],
    components: receipt.components.length, proofBytes: manifest.proofBytes, sourceSha256: manifest.sourceSha256,
    references: manifest.references, maxBytes, maxPeak, maxMillis, samples: target.tests.length,
    wordsBefore: compression.beforeWords, wordsAfter: compression.afterWords, combined, invalidControl: receipt.invalidControl,
    knownFive: { sourceSha256: transferProof.sourceSha256, sourceBytes: transferProof.proofBytes, receipt: five },
    transfer: checkTransfer(), globalFourteen: "unresolved" }, null, 2));
} else {
  throw new Error("Use --sources or --five-sources with an empty output directory, or omit options to compare recorded evidence");
}
