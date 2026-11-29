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

function checkedTallySource({ source, checks }, fallback, key) {
  const path = source ?? fallback;
  const record = read(path);
  if (!checks || !Object.keys(checks).length) throw new Error(`Missing tally checks for ${key}`);
  for (const [pointer, expected] of Object.entries(checks)) {
    if (!pointer.startsWith("/") || !["string", "number", "boolean"].includes(typeof expected)) {
      throw new Error(`Invalid tally check for ${key}`);
    }
    let actual = record;
    for (const segment of pointer.slice(1).split("/")) {
      const field = segment.replaceAll("~1", "/").replaceAll("~0", "~");
      actual = actual != null && Object.hasOwn(actual, field) ? actual[field] : undefined;
    }
    if (actual !== expected) throw new Error(`Tally evidence no longer matches ${key} at ${path}#${pointer}`);
  }
  return path;
}

function render() {
  const index = read(indexPath);
  if (index.schema_version !== "truth-harness.public-problem-coverage.v0") throw new Error("Unknown coverage index version");
  const { evidence_kinds, families, problem_collections } = index;
  const familyIds = new Set();
  const collectionIds = new Set();
  const header = [
    "# Problem coverage and gaps", "",
    "This page groups public evidence by problem type and lists the stable IDs from the linked catalogs and trial packets.",
    "The [results guide](../docs/RESULTS.md) explains how to review a proof or reproduce a result.", "",
    "This page is generated from [coverage.json](coverage.json). To update it, run `node tools/evidence-coverage.mjs --write` from the checkout.", "",
  ];
  const lines = [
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
  const counted = new Map();
  const openProbes = new Set();
  const continuations = [];
  for (const group of problem_collections) {
    const { id, title, source, entries, cases, replay, tally_catalog, external_benchmarks, open_problem_ids = [] } = group;
    if (!/^[a-z0-9-]+$/u.test(id) || collectionIds.has(id)) throw new Error(`Invalid or duplicate collection ID ${id}`);
    if (tally_catalog && (cases || entries !== "problems")) throw new Error(`Expected a benchmark catalog for ${id}`);
    collectionIds.add(id);
    const problems = read(source)[entries];
    if (!Array.isArray(problems) || !problems.length) throw new Error(`Missing entries for ${id}`);
    const ids = new Set(problems.map(problem => problem.id));
    if (ids.size !== problems.length || ids.has(undefined)) throw new Error(`Missing or duplicate problem ID in ${id}`);
    const openIds = new Set(open_problem_ids);
    if (openIds.size !== open_problem_ids.length || [...openIds].some(key => !ids.has(key))) {
      throw new Error(`Open problem IDs do not match the source collection ${id}`);
    }
    if (cases && (Object.keys(cases).length !== ids.size || Object.keys(cases).some(key => !ids.has(key)))) {
      throw new Error(`Case map does not match the frozen entries for ${id}`);
    }
    lines.push("", `### ${title}`, "", `${link(source, "Source collection")}${replay ? ` · ${link(replay, "Replay results")}` : ""}`, "",
      "| Problem key | Type | Recorded outcome | Tally |", "| --- | --- | --- | --- |");
    for (const problem of problems) {
      const key = `${id}/${problem.id}`;
      const publiclyOpen = openIds.has(problem.id);
      if (publiclyOpen) openProbes.add(key);
      const current = cases ? cases[problem.id] : { family: problem.domain, outcome: problem.status };
      if (!current.family || !current.outcome || (cases && !familyIds.has(current.family))) {
        throw new Error(`No type or outcome for ${key}`);
      }
      let tally = "";
      if (tally_catalog && problem.status === "solved-by-local-receipt") {
        const tasks = read(problem.suitePath).tasks;
        if (!problem.suiteTaskIds?.length || problem.suiteTaskIds.some(task => !tasks.some(entry => entry.id === task))) {
          throw new Error(`Missing replay tasks for ${key}`);
        }
        counted.set(key, "public-math");
        tally = link(problem.suitePath, "Counted");
      }
      if (current.tally) {
        if (current.continuation_of) throw new Error(`A continuation cannot earn a second tally for ${key}`);
        const evidence = checkedTallySource(current.tally, replay, key);
        counted.set(key, publiclyOpen ? "open-research" : external_benchmarks ? "external-benchmark" : "in-house");
        tally = link(evidence, "Counted");
      }
      if (current.continuation_of) {
        continuations.push([key,current.continuation_of]);
        tally = `Continuation of \`${current.continuation_of}\``;
      }
      lines.push(`| \`${key}\` | \`${current.family}\` | ${cell(current.outcome)} | ${tally || "—"} |`);
    }
  }
  for (const [key, target] of continuations) {
    if (!counted.has(target)) throw new Error(`Continuation ${key} must point to a counted problem`);
  }
  const total = category => [...counted.values()].filter(value => value === category).length;
  const tally = [
    "## Solved-problem tally", "",
    `**Ocean Bennett / Truth Harness · ${counted.size} distinct published problem${counted.size === 1 ? "" : "s"} solved**`, "",
    "The tally credits work in Ocean Bennett’s Truth Harness project, including agent-produced evidence.",
    "Each counted problem has a checked answer or refutation. Follow-up replays and variants within the same registered problem share its key.", "",
    "| Source | Count |", "| --- | ---: |",
    `| In-house synthetic experiment cases | ${total("in-house")} |`,
    `| Known public math probes | ${total("public-math")} |`,
    `| Externally published benchmark instances | ${total("external-benchmark")} |`,
    `| Publicly open research problems with a checked resolution | ${total("open-research")} |`, "",
    `The research watchlist tracks ${openProbes.size} problems that were publicly open at intake. A tracked problem contributes to the resolved count when a checked answer addresses the full original statement.`, "",
    "The problem tables below link each counted key to its replay evidence or benchmark suite. To add a new experiment solve, attach exact replay checks to its existing case key in `coverage.json`.", "",
  ];
  return `${[...header,...tally,...lines].join("\n")}\n`;
}

const expected = render();
const [mode] = process.argv.slice(2);
if (mode === "--write") writeFileSync(output, expected);
else if (mode === "--check") {
  if (readFileSync(output, "utf8") !== expected) throw new Error("Coverage page is stale. Run node tools/evidence-coverage.mjs --write.");
  console.log("Public coverage page matches its source, problem IDs, and evidence links.");
} else if (mode === undefined) process.stdout.write(expected);
else throw new Error("Use --write, --check, or omit the flag to print the coverage page.");
