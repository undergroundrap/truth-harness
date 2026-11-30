import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareSubsetSortingProof } from "../../../tools/sorting-network-subset-proof.mjs";
import { outputLayers, projectedLayers } from "./search.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const frozen = read("plan.json");
assert.equal(sha256(frozen), "de1277bcac508cb13aa0a243e26919bb9a18b0b47420e9f97b88f99041720c6e");
const plan = JSON.parse(frozen);
const query = i => json(`../output-sets/cases/${i}-sets.json`);
const get = (i, mode) => outputLayers(query(i), mode, plan.limits);

function sourceFor(name) {
  assert.ok(["forty-two", "five", "bad-ref"].includes(name), "Unknown subset proof case");
  const i = name === "five" ? 0 : 2;
  const proof = json(name === "five" ? "five/layers.json" : "forty-two/layers.json");
  return prepareSubsetSortingProof(query(i), proof, { badReference: name === "bad-ref" });
}

function score() {
  const comparison = plan.scopes.flatMap(i => ["exact", "subset"].map(mode => {
    const { key, mode: stored, peakBytes, ...recorded } = json(`comparisons/${i}-${mode}.json`);
    assert.equal(key, query(i).key);
    assert.equal(stored, mode);
    const { levels, ...fresh } = get(i, mode);
    assert.deepEqual(fresh, recorded);
    return { key, mode, peakBytes, ...fresh };
  }));
  assert.deepEqual(get(0, "subset").levels, json("five/layers.json"));
  assert.deepEqual(projectedLayers(14, get(2, "subset").levels), json("forty-two/layers.json"));
  const proofs = Object.fromEntries(["five", "forty-two"].map(name => {
    const s = sourceFor(name);
    const receipt = json(`${name}/receipt.json`);
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.theorem, s.theorem);
    assert.equal(receipt.challenge_sha256, sha256(s.challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(s.solution));
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    return [name, { references: s.references, layerSizes: s.layerSizes, receipt }];
  }));
  const modified = sourceFor("bad-ref");
  assert.notEqual(sha256(modified.solution), proofs["forty-two"].receipt.submitted_source_sha256);
  return { status: "replayed", comparison, proofs, metrics: json("metrics.json"), control: json("control.json") };
}

const [mode, name] = process.argv.slice(2);
if (mode === "--sources") console.log(JSON.stringify(sourceFor(name)));
else if (mode === undefined) console.log(JSON.stringify(score(), null, 2));
else throw new Error("Use --sources CASE or omit the option for the evidence comparison");