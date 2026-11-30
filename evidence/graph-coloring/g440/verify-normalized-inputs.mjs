import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parseDimacs, sha256 } from "../../../tools/rup-proof.mjs";

const [directory] = process.argv.slice(2);
assert.ok(directory, "Pass the generated CNF and proof directory");
const local = name => readFileSync(new URL(name, import.meta.url), "utf8");
const plan = local("normalized-plan.json");
const frozen = JSON.parse(local("normalized-inputs.json"));
assert.equal(sha256(plan), frozen.planSha256);
const raw = Object.fromEntries(Object.entries(frozen.artifacts).map(([name, hash]) => {
  const file = readFileSync(join(directory, name), "utf8");
  assert.equal(sha256(file), hash);
  return [name, file];
}));
assert.equal(sha256(raw["original.cnf"]), JSON.parse(plan).baseSha256);
const rows = name => {
  const result = parseDimacs(raw[name]);
  assert.equal(result.variableCount, 1760);
  return result.formula;
};
const base = rows("original.cnf");
const normalized = rows("unsplit.cnf");
assert.equal(base.length, frozen.originalClauses);
const anchors = base.slice(-3).flat();
assert.deepEqual(anchors, frozen.anchorVariables);

const derived = raw["normalize.lrat"].trimEnd().split("\n").map((line, i) => {
  const tokens = line.split(" ").map(Number);
  const [id, pivot, other, separator, hint, end] = tokens;
  assert.equal(tokens.length, 6);
  assert.equal(id, base.length + i + 1);
  assert.equal(separator, 0);
  assert.equal(end, 0);
  assert.ok(pivot < 0 && other < 0 && pivot !== other && !anchors.includes(-pivot));
  assert.equal(hint, -Math.floor(i / 6) - 1);
  assert.ok(base[-hint - 1].includes(-pivot) && base[-hint - 1].includes(-other));
  return [pivot, other];
});
assert.equal(derived.length, 440 * 6);
assert.equal(new Set(derived.map(pair => pair.toSorted((a, b) => a - b).join(","))).size, derived.length);
assert.deepEqual(normalized, [...base, ...derived]);
assert.equal(normalized.length, frozen.normalizedClauses);

const colors = base[frozen.splitVertex];
assert.deepEqual(colors, frozen.colors);
assert.ok(colors.every(lit => !anchors.includes(lit)));
for (const [color, lit] of colors.entries()) {
  assert.deepEqual(rows(`color${color}.cnf`), [...normalized, [lit]]);
}
const coverage = [colors, ...colors.map(lit => [-lit])];
assert.deepEqual(rows("coverage.cnf"), coverage);
const hole = rows("coverage-missing.cnf");
assert.deepEqual(hole, coverage.slice(0, -1));
const last = colors.at(-1);
assert.ok(hole.every(row => row.some(lit => lit === last || (lit < 0 && -lit !== last))));
console.log(JSON.stringify({ status: "bound", originalClauses: base.length, ratAdditions: derived.length,
  normalizedClauses: normalized.length, splitVertex: frozen.splitVertex, exactLeaves: colors.length,
  missingColorHasModel: true }, null, 2));
