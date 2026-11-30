import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, openSync, readFileSync, readSync, statSync } from "node:fs";
import { parseDimacs, sha256 } from "../../../../tools/rup-proof.mjs";

const maxId = 10_000_000;
const maxTrace = 256 * 1024 * 1024;
const chunkSize = 1024 * 1024;
const [cnfFile, traceFile] = process.argv.slice(2);
const rawCnf = readFileSync(cnfFile, "utf8");
const base = parseDimacs(rawCnf);
const rawBytes = statSync(traceFile).size;
assert.ok(rawBytes > 0 && rawBytes <= maxTrace, "trace input outside experiment limit");

const active = new Uint8Array(maxId + 1);
active.fill(1, 1, base.formula.length + 1);
const hash = createHash("sha256");
let largest = base.formula.length;
let closed = false;
let additions = 0, references = 0, deletes = 0, literalCount = 0;

function positive(token) {
  assert.match(token, /^[1-9][0-9]*$/u, "expected a positive clause ID");
  const value = Number(token);
  assert.ok(Number.isSafeInteger(value) && value <= maxId, "clause ID outside experiment limit");
  return value;
}

function checkLine(source) {
  const line = source.trim();
  if (line === "" || line[0] === "c") return;
  const row = line.split(/[\t ]+/u);
  assert.ok(!closed && row.at(-1) === "0", "unexpected record after empty clause or missing terminator");
  const id = positive(row[0]);
  if (row[1] === "d") {
    assert.ok(id === largest && row.length >= 4, "invalid deletion record");
    for (let i = 2; i < row.length - 1; i++) {
      const ref = positive(row[i]);
      assert.equal(active[ref], 1, "delete of inactive clause");
      active[ref] = 0;
      deletes++;
    }
    return;
  }
  const divider = row.indexOf("0", 1);
  assert.ok(id > largest && divider >= 1 && divider < row.length - 2, "invalid addition record");
  for (let i = 1; i < divider; i++) {
    assert.match(row[i], /^-?[1-9][0-9]*$/u, "invalid literal");
    assert.ok(Math.abs(Number(row[i])) <= base.variableCount, "literal exceeds formula variable count");
  }
  for (let i = divider + 1; i < row.length - 1; i++) {
    assert.equal(active[positive(row[i])], 1, "unknown or deleted RUP reference");
    references++;
  }
  literalCount += divider - 1;
  additions++;
  active[id] = 1;
  largest = id;
  closed = divider === 1;
}

const started = performance.now();
let carry = "";
for await (const block of createReadStream(traceFile, { highWaterMark: chunkSize })) {
  hash.update(block);
  const text = block.toString("latin1");
  assert.doesNotMatch(text, /[^\x09\x0A\x0D\x20-\x7E]/u, "trace is outside ASCII");
  const lines = (carry + text).split("\n");
  carry = lines.pop();
  assert.ok(carry.length <= chunkSize, "trace line exceeds experiment limit");
  for (const line of lines) checkLine(line);
}
if (carry) checkLine(carry);
assert.ok(closed, "trace has no final empty clause");
const validatedMs = Math.round(performance.now() - started);

const last = largest;
const needed = new Uint8Array(last + 1);
needed[last] = 1;
let retainedAdditions = 0, retainedReferences = 0, retainedLiterals = 0, retainedAsciiBytes = 0;

function retain(source) {
  const line = source.trim();
  const head = /^([1-9][0-9]*)[\t ]/u.exec(line);
  if (!head || !needed[Number(head[1])]) return;
  const row = line.split(/[\t ]+/u);
  if (row[1] === "d") return;
  const divider = row.indexOf("0", 1);
  for (let i = divider + 1; i < row.length - 1; i++) needed[Number(row[i])] = 1;
  retainedAdditions++;
  retainedLiterals += divider - 1;
  retainedReferences += row.length - divider - 2;
  retainedAsciiBytes += line.length + 1;
}

const trace = openSync(traceFile, "r");
const window = Buffer.alloc(chunkSize);
carry = "";
try {
  for (let offset = rawBytes; offset > 0;) {
    const take = Math.min(chunkSize, offset);
    offset -= take;
    assert.equal(readSync(trace, window, 0, take, offset), take);
    const lines = (window.toString("latin1", 0, take) + carry).split("\n");
    carry = lines[0];
    for (let i = lines.length - 1; i > 0; i--) retain(lines[i]);
  }
  if (carry) retain(carry);
} finally {
  closeSync(trace);
}
let referencedInputClauses = 0;
for (let id = 1; id <= base.formula.length; id++) referencedInputClauses += needed[id];

console.log(JSON.stringify({
  status: "closure-measured", rawBytes, dimacsSha256: sha256(rawCnf), lratSha256: hash.digest("hex"),
  variables: base.variableCount, inputClauses: base.formula.length, lastId: last,
  additions, references, deletes, literalCount, retainedAdditions, retainedReferences, retainedLiterals,
  retainedAsciiBytes, referencedInputClauses, validatedMs, totalMs: Math.round(performance.now() - started),
}, null, 2));
