import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [mode, output] = process.argv.slice(2);
assert.ok(output && (mode === "--prepare" || mode === "--summarize"));
const read = path => readFileSync(path, "utf8");
const digest = value => createHash("sha256").update(value).digest("hex");
const raw = read(new URL("timing-repeat-plan.json", import.meta.url));
const repeat = JSON.parse(raw);
const original = read(new URL("plan.json", import.meta.url));
assert.equal(digest(original), repeat.originalPlanSha256);
const plan = JSON.parse(original);
assert.equal(repeat.key, plan.key);
const layouts = repeat.order.layouts;
const cases = plan.measurement.payloads.map(({ bytes, iterations }) => [bytes, iterations * repeat.iterationsMultiplier]);
const native = join(output, "runs.jsonl");

if (mode === "--prepare") {
  writeFileSync(join(output, "repeat-input.rs"), "const ROUNDS: usize = " + plan.measurement.rounds + ";\n"
    + "const CASES: &[(usize, usize)] = &["
    + cases.map(([bytes, iterations]) => "(" + bytes + ", " + iterations + ")").join(", ") + "];\n", { flag: "wx" });
  writeFileSync(join(output, "blocks.txt"), String(repeat.blocks) + "\n", { flag: "wx" });
  process.exit(0);
}

const median = values => {
  const data = [...values].sort((a, b) => a - b);
  const half = Math.floor(data.length / 2);
  return data.length % 2 ? data[half] : (data[half - 1] + data[half]) / 2;
};
const observed = read(native).trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
assert.ok(observed.length <= repeat.blocks);
const blocks = observed.map((record, index) => {
  assert.equal(record.block, index);
  assert.equal(record.layout, layouts[index % layouts.length]);
  assert.equal(record.first, Math.floor(index / layouts.length) % 2 === 0 ? "baseline" : "candidate");
  if (record.exit !== 0) return record;
  const body = read(join(output, "blocks", String(index) + ".json"));
  const observations = JSON.parse(body);
  assert.equal(observations.length, cases.length * plan.measurement.rounds);
  const results = cases.map(([bytes, iterations], i) => {
    const rows = observations.slice(i * plan.measurement.rounds, (i + 1) * plan.measurement.rounds);
    for (const [round, row] of rows.entries()) {
      assert.equal(row.bytes, bytes);
      assert.equal(row.iterations, iterations);
      assert.equal(row.round, round);
      assert.ok(Number.isSafeInteger(row.baselineNs) && row.baselineNs > 0);
      assert.ok(Number.isSafeInteger(row.candidateNs) && row.candidateNs > 0);
    }
    return { bytes, medianRatio: median(rows.map(row => row.candidateNs / row.baselineNs)) };
  });
  return { ...record, observationsSha256: digest(body), results };
});

const score = Object.fromEntries(layouts.map(layout => {
  const rows = blocks.filter(block => block.layout === layout && block.exit === 0);
  const stats = cases.map(([bytes], i) => {
    const data = rows.map(block => block.results[i].medianRatio).sort((a, b) => a - b);
    if (!data.length) return { bytes, blocks: 0 };
    const quantile = quantile => data[Math.floor(quantile * (data.length - 1))];
    return { bytes, blocks: data.length, median: median(data), q10: quantile(0.1), q90: quantile(0.9),
      min: data[0], max: data.at(-1), belowParity: data.filter(value => value < 1).length };
  });
  return [layout, stats];
}));
const completed = blocks.filter(block => block.exit === 0).length;
console.log(JSON.stringify({ key: repeat.key, planSha256: digest(raw), scheduled: repeat.blocks,
  recorded: blocks.length, completed, failed: blocks.length - completed, absent: repeat.blocks - blocks.length,
  score, blocks }, null, 2));
