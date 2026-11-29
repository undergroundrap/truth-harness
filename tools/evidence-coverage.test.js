import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("keeps the public coverage page synchronized with the catalogs and evidence files", () => {
  const script = fileURLToPath(new URL("./evidence-coverage.mjs", import.meta.url));
  execFileSync(process.execPath, [script, "--check"], { stdio: "pipe" });
});

it("credits an evidence-backed case once and rejects failed evidence and double credit", () => {
  const root = mkdtempSync(join(tmpdir(), "truth-harness-tally-"));
  try {
    mkdirSync(join(root, "tools"));
    mkdirSync(join(root, "evidence"));
    const script = join(root, "tools", "evidence-coverage.mjs");
    copyFileSync(new URL("./evidence-coverage.mjs", import.meta.url), script);
    const write = (path, data) => writeFileSync(join(root,path), JSON.stringify(data));
    const tally = { checks: { "/accepted": true } };
    const cases = {
      original: { family: "test.problem", outcome: "Solved", tally },
      sequel: { family: "test.problem", outcome: "Replayed", continuation_of: "study/original" },
    };
    const index = { schema_version: "truth-harness.public-problem-coverage.v0", evidence_kinds: { exact: "Exact evidence" },
      families: [{ id: "test.problem", problem_type: "Test", kinds: ["exact"], scope: "Fixed test", gap: "Open",
        evidence: ["replay.json"] }],
      problem_collections: [{ id: "study", title: "Study", source: "cases.json", entries: "cases", cases, replay: "replay.json" }] };
    write("cases.json", { cases: [{ id: "original" }, { id: "sequel" }] });
    write("evidence/coverage.json", index);
    write("replay.json", { accepted: true });
    const run = () => spawnSync(process.execPath, [script], { encoding: "utf8" });
    expect(run().stdout).toContain("1 distinct published problem solved");
    write("replay.json", { accepted: false });
    expect(run().stderr).toContain("Tally evidence no longer matches study/original");
    write("replay.json", { accepted: true });
    cases.sequel.tally = tally;
    write("evidence/coverage.json", index);
    expect(run().stderr).toContain("A continuation cannot earn a second tally for study/sequel");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
