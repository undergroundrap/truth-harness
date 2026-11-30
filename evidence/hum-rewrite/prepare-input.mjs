import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [hum, out] = process.argv.slice(2);
assert.ok(hum && out, "Expected PINNED_HUM_TREE and FRESH_OUTPUT");
const digest = value => createHash("sha256").update(value).digest("hex");
const rawPlan = readFileSync(new URL("plan.json", import.meta.url));
const plan = JSON.parse(rawPlan);

const inputs = new Map();
for (const [path, expected] of Object.entries(plan.source.sha256)) {
  const bytes = readFileSync(join(hum, path));
  assert.equal(digest(bytes), expected, "Changed Hum input: " + path);
  inputs.set(path, bytes);
}

const signPath = "programs/integer_sign.hum";
const sign = inputs.get(signPath).toString("utf8");
const { payload } = JSON.parse(inputs.get("fixtures/backend_input/integer_sign.backend_input.v1.json"));
assert.equal(payload.source_revision, "sha256:" + digest(inputs.get(signPath)));
assert.equal(payload.argument.abi, "i64");
assert.equal(payload.output_authority.source, "stdout.write");
assert.equal(payload.output_authority.operator_consent, "required");
assert.deepEqual(payload.branches.map(({ predicate, tag, literal }) => [predicate, tag, literal]), [
  ["signed_less_than_zero", 0, "negative"],
  ["equal_to_zero", 1, "zero"],
  ["fallthrough", 2, "positive"]
]);
for (const snippet of ["if value < 0", "if value == 0", 'stdout_write("negative")',
  'stdout_write("zero")', 'stdout_write("positive")']) assert.ok(sign.includes(snippet), snippet);

const crate = "crates/hum-sha256/src/lib.rs";
const source = inputs.get(crate).toString("utf8");
const oldLine = "        let majority = " + plan.rewrite.before + ";\n";
const newLine = "        let majority = " + plan.rewrite.after + ";\n";
assert.equal(source.split(oldLine).length, 2, "The pinned expression must occur exactly once");
assert.ok(source.includes("let second = upper_a.wrapping_add(majority);"));
const changed = source.replace(oldLine, newLine);
assert.equal(changed.replace(newLine, oldLine), source);

function save(relative, bytes) {
  const path = join(out, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { flag: "wx" });
}

const minimal = "examples/core/minimal_add.hum";
for (const [name, expression, crateSource] of [
  ["baseline", plan.rewrite.before, source], ["candidate", plan.rewrite.after, changed]
]) {
  save(join(name, crate), crateSource);
  save(join(name, minimal), inputs.get(minimal));
  save(join(name, "majority.rs"), "#[unsafe(no_mangle)]\n"
    + "pub extern \"C\" fn hum_majority(a: u32, b: u32, c: u32) -> u32 {\n  " + expression + "\n}\n");
}

save("compiler-args.txt", [...plan.measurement.flags, "--target", plan.measurement.target].join("\n") + "\n");
save("compiler-commit.txt", plan.measurement.rustcCommit + "\n");
save("benchmark-input.rs", "const ROUNDS: usize = " + plan.measurement.rounds + ";\n"
  + "const CASES: &[(usize, usize)] = &["
  + plan.measurement.payloads.map(({ bytes, iterations }) => "(" + bytes + ", " + iterations + ")").join(", ")
  + "];\n");
save("input-receipt.json", JSON.stringify({
  key: plan.key, planSha256: digest(rawPlan), sourceCommit: plan.source.commit,
  sourceSha256: plan.source.sha256, changedCrateSha256: digest(changed),
  controls: { sourceRevision: payload.source_revision, branches: payload.branches.length, abi: payload.argument.abi }
}, null, 2) + "\n");
