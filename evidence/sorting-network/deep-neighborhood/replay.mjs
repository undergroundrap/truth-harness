import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "../../../tools/rup-proof.mjs";
import { validateNetwork } from "../../../tools/sorting-network-proof.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const jsonLines = name => read(name).trimEnd().split("\n").map(JSON.parse);
const frozen = {
  "three-replacement-plan.json": "b99f1d7eddab53054ccbfcd09a59cb1480745652b6dfbf99d7c588e33b1ce779",
  "alternate-14-plan.json": "4481d8105567f5a4f7de66fb4b8826269214ad5bd25b8c771b13c7d6f97e30b8",
  "deletion33-plan.json": "9d531460ace83487f1999a6310d52b7db98fb9917564e5a5078e1d4757799bd1",
  "beam-plan.json": "8daf9aaa81f470c0fa75a4f5bedd55dc1db77f9fb676cc10ec87783936dc0e89",
};
const observations = {
  "three-replacements.jsonl": "e34fb68b81ef1b352bebb97f1857e543d800ccd086fb0afe7a82c7391ead9f6d",
  "alternate-14.jsonl": "9e1be3a5a2e6dece4c891a94108ba199df0ff46de0c3ceffb00a092f68be8c56",
  "deletion33.jsonl": "e5c363f37a603e3abf1044c8aea282ff94a5e41130a69f6fe0b3e902cf622a03",
  "beam-1.jsonl": "6cd2629df90097f6998a5bcadb0b2e98e5a0a41194623d9c5b6263780acb94fc",
  "beam-8.jsonl": "82ff76c8cd98f0f5da1c75b4c866e7774e2bb0eeb87512acbb19deccf7bd5ee0",
};
for (const [name, digest] of Object.entries({ ...frozen, ...observations })) {
  assert.equal(sha256(read(name)), digest, name);
}

const threePlan = json("three-replacement-plan.json");
const alternatePlan = json("alternate-14-plan.json");
const deletionPlan = json("deletion33-plan.json");
const beamPlan = json("beam-plan.json");
const target = threePlan.target;
const baseline = json("../frozen.json").cases.find(c => c.key === threePlan.baseline);
const { wires } = baseline;
const original = validateNetwork(wires, baseline.layers.flat());
const alternateNetwork = validateNetwork(wires, alternatePlan.baseline.layers.flat());
const prior = json("../search-result.json").witnesses;
const learned = jsonLines("../neighborhood/observed.jsonl").at(-1).learned;
const seen = [...prior, ...learned];
assert.equal(prior.length, 64);
assert.equal(learned.length, 169);
assert.equal(new Set(seen).size, seen.length);
const input = network => [...network.map(pair => pair.join(" ")), ...seen].join("\n") + "\n";
assert.equal(read("three-replacements.input"), input(original));
assert.equal(read("alternate-14.input"), input(alternateNetwork));

const alternatives = wires * (wires - 1) / 2 - 1;
const positions = original.length - 1;
const countKeys = ["evaluations", "frozenScreened", "previousScreened", "adaptiveScreened", "exactChecks"];
const zeroCounts = () => Object.fromEntries(countKeys.map(key => [key, 0]));
function checkCounts(current, previous, n) {
  assert.equal(current.complete, true);
  for (const key of countKeys) {
    assert.ok(Number.isSafeInteger(current[key]) && current[key] >= previous[key]);
  }
  assert.equal(current.evaluations - previous.evaluations, n);
  assert.equal(current.evaluations, countKeys.slice(1).reduce((total, key) => total + current[key], 0));
}
function sumCounts(rows) {
  return Object.fromEntries(countKeys.map(key => [key, rows.reduce((total, row) => total + row[key], 0)]));
}
function checkLearned(end, totals) {
  assert.equal(end.status, "neighborhood-exhausted");
  assert.equal(end.learned.length, Math.min(totals.exactChecks, 192));
  assert.ok(end.learned.every(word => Number.isInteger(word) && word >= 0 && word < 2 ** wires));
  assert.equal(new Set([...seen, ...end.learned]).size, seen.length + end.learned.length);
  return end.learned.length;
}
function checkTriples(filename, deletions, expected) {
  const rows = jsonLines(filename);
  const end = rows.pop();
  const firstSlots = positions - 2;
  assert.equal(rows.length, deletions.length * firstSlots);
  const finishes = deletions.map((deletion, index) => {
    let previous = zeroCounts();
    for (let first = 0; first < firstSlots; first += 1) {
      const row = rows[index * firstSlots + first];
      assert.equal(row.deletion, deletion);
      assert.equal(row.first, first);
      const left = positions - first - 1;
      checkCounts(row, previous, left * (left - 1) / 2 * alternatives ** 3);
      previous = row;
    }
    return previous;
  });
  const totals = sumCounts(finishes);
  assert.equal(totals.evaluations, expected);
  return { completedDeletions: deletions, completedSlices: rows.length, ...totals, learned: checkLearned(end, totals) };
}
function checkAlternate() {
  const rows = jsonLines("alternate-14.jsonl");
  const end = rows.pop();
  const perPair = 1 + positions * alternatives + positions * (positions - 1) / 2 * alternatives ** 2;
  let cursor = 0;
  for (let first = 0; first < alternateNetwork.length; first += 1) {
    for (let second = first + 1; second < alternateNetwork.length; second += 1) {
      const row = rows[cursor++];
      assert.equal(row.firstDeletion, first);
      assert.equal(row.secondDeletion, second);
      checkCounts(row, zeroCounts(), perPair);
    }
  }
  assert.equal(cursor, rows.length);
  const totals = sumCounts(rows);
  return { completedDeletionPairs: cursor, ...totals, learned: checkLearned(end, totals) };
}
function failures(network) {
  const failed = [];
  for (let word = 0; word < 2 ** wires; word += 1) {
    const input = Array.from({ length: wires }, (_, i) => (word >> i) & 1);
    const output = input.slice();
    for (const [i, j] of network) {
      if (output[i] > output[j]) [output[i], output[j]] = [output[j], output[i]];
    }
    if (output.some((value, i) => i + 1 < wires && value > output[i + 1])) {
      failed.push({ word, weight: input.reduce((a, b) => a + b, 0), input, output });
    }
  }
  return failed;
}

assert.deepEqual(failures(original), []);
assert.deepEqual(failures(alternateNetwork), []);
const beam = json("beam-counterexamples.json");
const best = validateNetwork(wires, beam.network);
assert.equal(best.length, positions);
const matchingDeletions = original.flatMap((_, i) =>
  original.filter((_, j) => i !== j).every(([low, high], k) => low === best[k][0] && high === best[k][1]) ? [i] : []);
const counterexamples = failures(best);
assert.deepEqual(counterexamples, beam.cases);
assert.deepEqual(counterexamples.map(c => c.word), deletionPlan.regressionWords);
assert.deepEqual(beam.failedWords, deletionPlan.regressionWords);
assert.deepEqual(matchingDeletions, beam.deletions);
assert.deepEqual(matchingDeletions, [33]);
assert.equal(best.findIndex(([a, b], i) => a !== original[i][0] || b !== original[i][1]), beam.prefixCommon);
const search = beamPlan.arms.map(width => {
  const rows = jsonLines(`beam-${width}.jsonl`);
  const end = rows.pop();
  assert.equal(rows.shift().phase, "seeds");
  assert.equal(end.status, "unresolved");
  assert.equal(end.evaluated, beamPlan.limits.editEvaluations);
  assert.equal(end.bestFailures, counterexamples.length);
  assert.deepEqual(end.network, best);
  return { width, rounds: rows.length, evaluations: end.evaluated, failures: end.bestFailures };
});
const triples = checkTriples("three-replacements.jsonl", threePlan.deletionIndices, threePlan.scheduledEvaluations);
const deletion33 = checkTriples("deletion33.jsonl", matchingDeletions, deletionPlan.evaluations);
const alternate = checkAlternate();
const evaluations = triples.evaluations + deletion33.evaluations + alternate.evaluations;
console.log(JSON.stringify({ status: "replayed", target, evaluations, triples, deletion33, alternate, beam: search,
  failedWords: beam.failedWords, candidateFound: false, globalTarget: "unresolved" }, null, 2));
