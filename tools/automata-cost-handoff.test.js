import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planAutomataCostHandoff, replayAutomataCostHandoff } from "./automata-cost-handoff.mjs";

const fixture = fileURLToPath(new URL("../fixtures/weighted-paths/automata-handoff-query.json", import.meta.url));
const submittedFixture = fileURLToPath(new URL("../fixtures/weighted-paths/automata-handoff-submission.json", import.meta.url));
const queryRaw = readFileSync(fixture, "utf8");
const query = JSON.parse(queryRaw);
const cli = fileURLToPath(new URL("./automata-cost-handoff.mjs", import.meta.url));
const producer = fileURLToPath(new URL("../fixtures/weighted-paths/produce_labels.py", import.meta.url));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const label = (distance, rank) => ({ distance, rank });
const labels = [label("0",0),null,null,null,label("4",1),null,null,label("9",3),label("8",2)];
const claim = { kind: "least_cost", word: ["r","r","t"], cost: "9" };
function evidence(plan, assigned = labels, statement = claim) {
  return { schema_version: "truth-harness.automata-cost-handoff-submission.v0",
    query_sha256: plan.query_sha256, graph_sha256: plan.graph_sha256, labels: assigned, claim: statement };
}

describe("model-bound automata handoff", () => {
  it("plans a canonical weighted graph including a pre-transition pair fee, without claiming proof", () => {
    const plan = planAutomataCostHandoff(queryRaw);
    expect(plan).toMatchObject({ status: "ready", proof_checker_backed: false, query_sha256: sha(queryRaw),
      mismatch_vertices: [2,5,6,7], graph: { vertex_count: 9, source: 0 },
      steps: [
        { id: "product_graph", requires: [] },
        { id: "weighted_distances", requires: ["product_graph"] },
        { id: "original_claim", requires: ["product_graph","weighted_distances"] },
      ],
    });
    expect(plan.graph.edges).toHaveLength(18);
    expect(plan.graph.edges[17]).toEqual([8,7,"1"]);
    expect(plan.graph_sha256).toBe(sha(JSON.stringify(plan.graph)));
    expect(plan.checks.claim.status).toBe("not_checked");
    expect(plan).not.toHaveProperty("trust");
    expect(planAutomataCostHandoff(queryRaw)).toEqual(plan);
  });

  it("uses an independent distance producer, then checks the labels and lifted original claim", () => {
    const plan = planAutomataCostHandoff(queryRaw);
    const run = spawnSync("python", ["-I", producer], {
      input: JSON.stringify(plan.graph), encoding: "utf8", timeout: 7000, shell: false, windowsHide: true,
    });
    if (run.error) throw run.error;
    expect(run.status, run.stderr).toBe(0);
    const produced = JSON.parse(run.stdout);
    const submission = JSON.stringify(evidence(plan, produced.labels));
    const result = replayAutomataCostHandoff(queryRaw, submission);
    expect(result).toMatchObject({ status: "replayed", proof_checker_backed: false, query_sha256: sha(queryRaw),
      graph_sha256: plan.graph_sha256, submission_sha256: sha(submission),
      instance: { status: "accepted", proof_checker_backed: false, theorem: "least_cost_distinguishing_word",
        checks: { weighted_distance_certificate: { status: "pass" },
          claim: { status: "pass", minimum_cost: "9", terminal_pair: [2,1], word_length: 3 } } },
    });
    expect(result.model_sha256).toBe(result.instance.model_sha256);
    expect(result.certificate_sha256).toBe(result.instance.certificate_sha256);
  });

  it("checks an original-language absence claim and a zero-cost empty word", () => {
    const identical = JSON.stringify({ ...query, right: query.left });
    const noWord = evidence(planAutomataCostHandoff(identical),
      [label("0",0),null,null,null,label("4",1),null,null,null,label("8",2)],
      { kind: "no_distinguishing_word" });
    expect(replayAutomataCostHandoff(identical, JSON.stringify(noWord))).toMatchObject({
      status: "replayed", instance: { theorem: "no_distinguishing_word_of_unreachable_mismatches" },
    });
    const initial = JSON.stringify({ ...query, left: { ...query.left, accepting: [0,2] } });
    const empty = evidence(planAutomataCostHandoff(initial), labels, { kind: "least_cost", word: [], cost: "0" });
    expect(replayAutomataCostHandoff(initial, JSON.stringify(empty))).toMatchObject({ status: "replayed",
      instance: { checks: { claim: { status: "pass", minimum_cost: "0", word_length: 0 } } } });
  });

  it("rejects stale bytes, a forged graph binding, stale labels, and a false lifted claim", () => {
    const plan = planAutomataCostHandoff(queryRaw);
    const submission = evidence(plan);
    const replay = (q, s) => replayAutomataCostHandoff(q, JSON.stringify(s));
    expect(replay(queryRaw + " ", submission)).toMatchObject({ status: "rejected", error: "query_digest_mismatch" });
    expect(replay(queryRaw, { ...submission, graph_sha256: "0".repeat(64) }))
      .toMatchObject({ status: "rejected", error: "graph_digest_mismatch" });
    const cheaper = JSON.stringify({ ...query, fee_overrides: [[2,2,"t","0"]] });
    expect(replay(cheaper, evidence(planAutomataCostHandoff(cheaper))))
      .toMatchObject({ status: "rejected", instance: { checks: {
        weighted_distance_certificate: { status: "fail" }, claim: { status: "not_checked" },
      } } });
    expect(replay(queryRaw, { ...submission, claim: { ...claim, cost: "8" } }))
      .toMatchObject({ status: "rejected", instance: { checks: {
        weighted_distance_certificate: { status: "pass" }, claim: { status: "fail", reason: "word_cost_mismatch" },
      } } });
    expect(replay(queryRaw, { ...submission, graph: plan.graph })).toMatchObject({ status: "invalid" });
    expect(replay(queryRaw, { ...submission, trust: "proved" })).toMatchObject({ status: "invalid" });
  });

  it("distinguishes unsupported assumptions, invalid documents, and the graph byte budget", () => {
    const negative = { ...query, fee_overrides: [[2,2,"t","-1"]] };
    expect(planAutomataCostHandoff(JSON.stringify(negative))).toMatchObject({ status: "declined",
      checks: { nonnegative_exact_fees: { status: "fail", reason: "invalid_fee_override" } } });
    const partial = { ...query, right: { ...query.right, transitions: [[1],[2,1],[2,1]] } };
    expect(planAutomataCostHandoff(JSON.stringify(partial))).toMatchObject({ status: "declined",
      checks: { total_deterministic_transitions: { status: "fail", reason: "symbol_count_mismatch" } } });
    expect(planAutomataCostHandoff(JSON.stringify({ ...query, claim }))).toMatchObject({ status: "invalid" });
    expect(planAutomataCostHandoff(queryRaw.replace('"alphabet":', '"alphabet": [], "alphabet":')))
      .toMatchObject({ status: "invalid" });
    const machine = n => ({ start: 0, accepting: [], transitions: Array.from({ length: n }, () => [0]) });
    expect(planAutomataCostHandoff(JSON.stringify({ schema_version: query.schema_version, alphabet: ["a"],
      fees: ["9".repeat(128)], left: machine(66), right: machine(8) })))
      .toMatchObject({ status: "declined", error: "product_graph_exceeds_certificate_byte_limit" });
  });

  it("rejects nested malformed evidence before JSON serialization can change it", () => {
    const plan = planAutomataCostHandoff(queryRaw);
    const raw = JSON.stringify(evidence(plan));
    for (const bad of ["9".repeat(310), "[".repeat(10000) + "0" + "]".repeat(10000)]) {
      expect(replayAutomataCostHandoff(queryRaw, raw.replace("null", bad)))
        .toMatchObject({ status: "invalid", error: "invalid_submission" });
    }
    const badClaim = evidence(plan, labels, { ...claim, word: [["r"],"r","t"] });
    expect(replayAutomataCostHandoff(queryRaw, JSON.stringify(badClaim)))
      .toMatchObject({ status: "invalid", error: "invalid_submission" });
  });

  it("supports file and byte-faithful stdin and reserves exit 0 for ready or replayed", () => {
    const run = (args, input) => {
      const out = spawnSync(process.execPath, [cli, ...args],
        { input, encoding: "utf8", timeout: 7000, windowsHide: true, shell: false });
      if (out.error) throw out.error;
      return out;
    };
    const file = run(["plan", fixture]), stdin = run(["plan", "-"], queryRaw);
    expect(file.status, file.stderr).toBe(0);
    expect(stdin.status, stdin.stderr).toBe(0);
    expect(stdin.stdout).toBe(file.stdout);
    const plan = JSON.parse(file.stdout);
    const replayed = run(["replay", fixture, submittedFixture]);
    expect(replayed.status, replayed.stderr).toBe(0);
    expect(JSON.parse(replayed.stdout).instance.checks.claim.minimum_cost).toBe("9");
    expect(run(["replay", fixture, "-"], JSON.stringify(evidence(plan))).status).toBe(0);
    expect(run(["replay", fixture, "-"], JSON.stringify({ ...evidence(plan), graph_sha256: "a".repeat(64) })).status).toBe(1);
    expect(run(["replay", "-", "-"]).status).toBe(2);
  });
});
