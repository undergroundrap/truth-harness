import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const maxBytes = 4 * 1024 * 1024;
const maxClauseId = 10_000_000;
export const sha256 = raw => createHash("sha256").update(raw).digest("hex");

function rows(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > maxBytes || /[^\x09\x0A\x0D\x20-\x7e]/u.test(raw)) {
    throw new Error("Expected bounded ASCII CNF or LRAT text");
  }
  return raw.split(/\r?\n/u).map(line => line.trim()).filter(line => line !== "").map(line => line.split(/[\t ]+/u));
}

function integer(token, min, max) {
  const value = Number(token);
  if (!/^(?:0|-?[1-9]\d*)$/u.test(token ?? "") || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error("Invalid CNF or LRAT integer");
  }
  return value;
}

function literals(tokens, variableCount) {
  return tokens.map(token => {
    const lit = integer(token, -variableCount, variableCount);
    if (lit === 0) throw new Error("Unexpected clause terminator");
    return lit;
  });
}

export function parseDimacs(raw) {
  const [header, ...clauses] = rows(raw).filter(row => row[0] !== "c");
  if (header?.length !== 4 || header[0] !== "p" || header[1] !== "cnf") {
    throw new Error("Expected a DIMACS CNF header");
  }
  const variableCount = integer(header[2], 0, maxClauseId);
  const clauseCount = integer(header[3], 0, maxClauseId);
  if (clauses.length !== clauseCount) throw new Error("DIMACS clause count mismatch");
  const formula = clauses.map(row => {
    if (row.at(-1) !== "0") throw new Error("Unterminated DIMACS clause");
    return literals(row.slice(0, -1), variableCount);
  });
  return { variableCount, formula };
}

export function parseRupLrat(raw, { variableCount, formula }) {
  const active = new Map(formula.map((_, index) => [index + 1, index]));
  const steps = [];
  let largestId = formula.length;
  let closed = false;
  for (const row of rows(raw)) {
    if (row[0] === "c") continue;
    if (row.at(-1) !== "0" || closed) throw new Error("Unexpected LRAT record or terminator");
    const id = integer(row[0], 1, maxClauseId);
    if (row[1] === "d") {
      if (id !== largestId || row.length < 4) throw new Error("Invalid LRAT deletion record");
      for (const token of row.slice(2, -1)) {
        if (!active.delete(integer(token, 1, maxClauseId))) throw new Error("Unknown LRAT deletion ID");
      }
      continue;
    }
    const separator = row.indexOf("0", 1);
    if (id <= largestId || separator < 1 || separator >= row.length - 2) throw new Error("Invalid LRAT addition");
    const clause = literals(row.slice(1, separator), variableCount);
    const hints = row.slice(separator + 1, -1).map(token => {
      if (token.startsWith("-")) throw new Error("LRAT RAT hints are outside the supported RUP fragment");
      const index = active.get(integer(token, 1, maxClauseId));
      if (index === undefined) throw new Error("Unknown or deleted LRAT hint ID");
      return index;
    });
    active.set(id, formula.length + steps.length);
    largestId = id;
    steps.push({ clause, hints });
    closed = clause.length === 0;
  }
  if (!closed) throw new Error("Expected a final empty LRAT clause");
  return steps;
}

const list = items => `[${items.join(", ")}]`;
const clauseTerm = clause => list(clause.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`));

export function rupTerms(dimacs, lrat) {
  const cnf = parseDimacs(dimacs);
  const steps = parseRupLrat(lrat, cnf);
  return {
    formula: list(cnf.formula.map(clauseTerm)),
    proof: list(steps.map(({ clause, hints }) => `⟨${clauseTerm(clause)}, ${list(hints)}⟩`))
  };
}

export function rupModelSource() {
  return readFileSync(new URL("../docs/examples/lean-sorting-network/Rup.lean", import.meta.url), "utf8");
}

export function prepareRupProof(dimacs, lrat) {
  const { formula, proof } = rupTerms(dimacs, lrat);
  const common = `${rupModelSource()}\n\nopen TruthHarness.Rup\n\n` +
    `def claimedFormula : Formula := ${formula}\n\n` +
    "theorem rup_unsat : Formula.Unsat claimedFormula :=\n";
  return {
    challenge: common + "  by sorry\n",
    solution: common + `  check_sound (proof := ${proof}) (by decide +kernel)\n`,
    dimacsSha256: sha256(dimacs),
    lratSha256: sha256(lrat)
  };
}
