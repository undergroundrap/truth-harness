import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { prepareColoringProof } from "../../tools/graph-coloring-proof.mjs";
import { sha256 } from "../../tools/rup-proof.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const [name, output] = process.argv.slice(2);
assert.ok(["complete-four", "moser-spindle", "changed-byte"].includes(name) && output);
const graphName = name === "changed-byte" ? "complete-four" : name;
const frozen = read("./plan.json");
assert.equal(sha256(frozen), "74e7d8ddf28fb90b5f498fe92de145bbd2c68605a1e210aeb979a7a26b26f49f");
const query = JSON.parse(frozen).cases.find(entry => entry.key === `graph-coloring/${graphName}`);
const original = read(`./${graphName}/query.cnf`);
const lrat = read(`./${graphName}/proof.lrat`);
const proof = prepareColoringProof(query, original, lrat);
const text = name === "changed-byte" ? original.replace("\n1 2 3 0\n", "\n2 2 3 0\n") : original;
if (name === "changed-byte") assert.notEqual(text, original);
const parser = read("../../docs/examples/lean-graph-coloring/DimacsAscii.lean").replaceAll("\r\n", "\n");
const bytes = `[${Array.from(Buffer.from(text, "utf8")).join(", ")}]`;
const dimensions = query.vertices * query.colors;
const suffix = `\n${parser}
def frozenDimacs : List Nat := ${bytes}

theorem raw_chromatic_exact :
    TruthHarness.Dimacs.parseFile frozenDimacs = some (${dimensions}, encoding claimedEdges ${query.colors}) ∧
      ¬Colorable claimedEdges ${query.colors} ∧ Colorable claimedEdges ${query.colors + 1} := by
`;
const solution = proof.solution + suffix +
  `  have parsed : TruthHarness.Dimacs.parseFile frozenDimacs = some (${dimensions}, originalClauses) := by decide +kernel
  obtain ⟨binding, lower, upper⟩ := chromatic_exact
  exact ⟨binding ▸ parsed, lower, upper⟩
`;
writeFileSync(join(output, "solution.lean"), solution, { flag: "wx" });
writeFileSync(join(output, "challenge.lean"), proof.challenge + suffix + "  sorry\n", { flag: "wx" });
