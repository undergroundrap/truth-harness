import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { findWeightedAutomataMinimum } from "../../tools/weighted-automata-equivalence.mjs";

const sha256 = raw => createHash("sha256").update(raw).digest("hex");
const minimumVersion = "truth-harness.weighted-automata-minimization.v0";
const equivalenceVersion = "truth-harness.weighted-automata-equivalence.v0";
const nonnegativeVersion = "truth-harness.weighted-automata-nonnegative-bound-certificate.v0";

function cycle(half, low) {
  const size = 2 * half;
  const positions = Array.from({ length: size }, (_, index) => index);
  return {
    initial: positions.map(index => index === 0 ? "1" : "0"),
    transitions: [positions.map(source => positions.map(target => target === (source + 1) % size ? "1" : "0"))],
    final: positions.map(index => index < half ? low : "1")
  };
}

const negated = value => value === "0" ? value : value.startsWith("-") ? value.slice(1) : "-" + value;
const letters = (symbol, length) => Array(length).fill(symbol);

export function prepareNonnegativeRealization(alphabet, { initial, transitions, final }, prefixes, suffixes) {
  const upper = { initial, transitions, final };
  const unrestricted = findWeightedAutomataMinimum(JSON.stringify({ schema_version: minimumVersion, alphabet, model: upper }));
  assert.equal(unrestricted.status, "accepted");
  const compact = unrestricted.certificate.minimized;
  const query = JSON.stringify({ schema_version: minimumVersion, alphabet, model: compact });
  const pair = JSON.stringify({ schema_version: equivalenceVersion, alphabet, left: compact, right: upper });
  const span = unrestricted.certificate.equivalence;
  const split = upper.initial.length;
  const rows = span.kind === "span" ?
    { basis: span.basis.map(row => [...row.slice(split), ...row.slice(0, split)].map(negated)) } : {};

  return { query, unrestricted, certificate: {
    schema_version: nonnegativeVersion, query_sha256: sha256(query), minimized: upper,
    prefixes, suffixes,
    equivalence: { ...span, query_sha256: sha256(pair), ...rows }
  } };
}


export function preparePeriodicRealization(alphabet, half, low) {
  const word = length => letters(alphabet[0], length);
  const ends = Array.from({ length: 2 * half }, (_, index) => index);
  return prepareNonnegativeRealization(alphabet, cycle(half, low), ends.map(word),
    ends.map(index => word((half - index + 2 * half) % (2 * half))));
}
