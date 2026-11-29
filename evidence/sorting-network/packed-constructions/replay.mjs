import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { prepareConstructionProof } from "../../../tools/sorting-network-construction.mjs";
import { checkSortingNetwork } from "../../../tools/sorting-network-proof.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const published = JSON.parse(read("../frozen.json")).cases;
const holdout = read("holdout.json");
const holdoutSha256 = sha256(holdout);
assert.equal(holdoutSha256, "244d22f5f7f18c2a1e37b6b6d5ec215710eb6aeec2c9fb299b529958ae3fd85b");
const find = key => published.find(item => item.key === `sorting-network/${key}`);
const inputs = {
  nine: find("published-9-size-25"),
  ten: find("published-10-size-29"),
  fourteen: find("published-14-size-51"),
  sixteen: JSON.parse(holdout),
  broken: find("broken-3")
};

function sources(name) {
  assert.ok(Object.hasOwn(inputs, name), "Unknown packed construction case");
  const { wires, layers } = inputs[name];
  return prepareConstructionProof(wires, layers.flat());
}

function replay() {
  const cases = Object.fromEntries(Object.entries(inputs).map(([name, item]) => {
    const network = item.layers.flat();
    const checked = checkSortingNetwork(item.wires, network);
    assert.deepEqual(checked, item.expected);
    const proof = sources(name);
    if (name === "broken") return [name, { key: item.key, ...checked, submittedSourceSha256: sha256(proof.solution) }];
    const receipt = JSON.parse(read(`${name}-receipt.json`));
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.trust, "proved");
    assert.equal(receipt.theorem, proof.theorem);
    assert.deepEqual(receipt.kernels, ["lean", "nanoda"]);
    assert.equal(receipt.challenge_sha256, sha256(proof.challenge));
    assert.equal(receipt.submitted_source_sha256, sha256(proof.solution));
    return [name, { key: item.key, wires: item.wires, ...checked, receipt }];
  }));
  return { status: "replayed", holdoutSha256, cases };
}

const [mode, name] = process.argv.slice(2);
if (mode === undefined) console.log(JSON.stringify(replay(), null, 2));
else if (mode === "--sources") console.log(JSON.stringify(sources(name)));
else throw new Error("Use --sources CASE or omit the flag for the exact replay");
