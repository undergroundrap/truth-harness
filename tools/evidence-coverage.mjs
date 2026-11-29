import { readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "evidence/COVERAGE.md");
const indexPath = "evidence/coverage.json";

function localFile(path) {
  if (typeof path !== "string" || !/^[\w.-]+(?:\/[\w.-]+)*$/u.test(path)
    || path.split("/").some(part => part === "." || part === "..")) {
    throw new Error(`Invalid repository link ${JSON.stringify(path)}`);
  }
  const filename = resolve(root, path);
  if (!statSync(filename).isFile()) throw new Error(`Expected a file at ${path}`);
  return filename;
}

const read = path => JSON.parse(readFileSync(localFile(path), "utf8"));
const cell = text => String(text).replaceAll("|", "\\|").replaceAll(/\r?\n/gu, " ");
const link = (path, label) => {
  localFile(path);
  return `[${label}](../${path})`;
};

function evidenceLink(path) {
  const fallback = path.split("/").at(-1).replace(/\.[^.]+$/u, "").replaceAll(/[-_]/gu, " ");
  const title = path.endsWith(".md") && readFileSync(localFile(path), "utf8").match(/^# (.+)$/mu)?.[1];
  return link(path, cell(title || fallback));
}

function render() {
  const index = read(indexPath);
  if (index.schema_version !== "truth-harness.public-problem-coverage.v0") throw new Error("Unknown coverage index version");
  const { evidence_kinds, families, problem_collections } = index;
  const familyIds = new Set();
  const collectionIds = new Set();
  const lines = [
    "# Problem coverage and gaps", "",
    "This page groups public evidence by problem type and lists the stable IDs from the linked catalogs and trial packets.",
    "The [results guide](../docs/RESULTS.md) explains how to review a proof or reproduce a result.", "",
    "This page is generated from [coverage.json](coverage.json). To update it, run `node tools/evidence-coverage.mjs --write` from the checkout.", "",
    "## Evidence key", "",
    ...Object.entries(evidence_kinds).map(([kind, meaning]) => `- **\`${kind}\`** ${meaning}`), "",
    "## Problem families", "",
    "| Stable ID | Problem type | Evidence | Checked scope | Gap |",
    "| --- | --- | --- | --- | --- |",
  ];

  for (const family of families) {
    const { id, problem_type, kinds, scope, evidence, gap } = family;
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/u.test(id) || familyIds.has(id)) throw new Error(`Invalid or duplicate family ID ${id}`);
    if (!kinds.length || kinds.some(kind => !Object.hasOwn(evidence_kinds, kind))) throw new Error(`Invalid evidence kind in ${id}`);
    if (![problem_type, scope, gap].every(value => typeof value === "string" && value.trim()) || !evidence.length) {
      throw new Error(`Missing scope, gap, or evidence in ${id}`);
    }
    familyIds.add(id);
    const refs = evidence.map(evidenceLink).join(", ");
    lines.push(`| \`${id}\` | ${cell(problem_type)} | ${kinds.map(kind => `\`${kind}\``).join(", ")} · ${refs} | ${cell(scope)} | ${cell(gap)} |`);
  }

  lines.push("", "## Public problem IDs", "",
    "The source collections own the problem statements, scope and provenance. Agent verdicts refer to the published runs.");
  for (const group of problem_collections) {
    const { id, title, source, entries, cases, replay } = group;
    if (!/^[a-z0-9-]+$/u.test(id) || collectionIds.has(id)) throw new Error(`Invalid or duplicate collection ID ${id}`);
    collectionIds.add(id);
    const problems = read(source)[entries];
    if (!Array.isArray(problems) || !problems.length) throw new Error(`Missing entries for ${id}`);
    const ids = new Set(problems.map(problem => problem.id));
    if (ids.size !== problems.length || ids.has(undefined)) throw new Error(`Missing or duplicate problem ID in ${id}`);
    if (cases && (Object.keys(cases).length !== ids.size || Object.keys(cases).some(key => !ids.has(key)))) {
      throw new Error(`Case map does not match the frozen entries for ${id}`);
    }
    lines.push("", `### ${title}`, "", `${link(source, "Source collection")}${replay ? ` · ${link(replay, "Replay results")}` : ""}`, "",
      "| Problem key | Type | Recorded outcome |", "| --- | --- | --- |");
    for (const problem of problems) {
      const current = cases ? cases[problem.id] : { family: problem.domain, outcome: problem.status };
      if (!current.family || !current.outcome || (cases && !familyIds.has(current.family))) {
        throw new Error(`No type or outcome for ${id}/${problem.id}`);
      }
      lines.push(`| \`${id}/${problem.id}\` | \`${current.family}\` | ${cell(current.outcome)} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

const expected = render();
const [mode] = process.argv.slice(2);
if (mode === "--write") writeFileSync(output, expected);
else if (mode === "--check") {
  if (readFileSync(output, "utf8") !== expected) throw new Error("Coverage page is stale. Run node tools/evidence-coverage.mjs --write.");
  console.log("Public coverage page matches its source, problem IDs, and evidence links.");
} else if (mode === undefined) process.stdout.write(expected);
else throw new Error("Use --write, --check, or omit the flag to print the coverage page.");
