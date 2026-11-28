import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planAutomataCostHandoff, recoverAutomataCostHandoff, replayAutomataCostHandoff } from "./automata-cost-handoff.mjs";
import { inspectWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const file = name => fileURLToPath(new URL(`../fixtures/weighted-paths/automata-handoff-${name}.json`, import.meta.url));
const queryRaw = readFileSync(file("query"), "utf8"), labelsRaw = readFileSync(file("labels"), "utf8");
const query = JSON.parse(queryRaw), supplied = JSON.parse(labelsRaw);
const cli = fileURLToPath(new URL("./automata-cost-handoff.mjs", import.meta.url));
const sha = raw => createHash("sha256").update(raw).digest("hex");
const label = (distance, rank) => ({ distance, rank });
const pack = (subject, labels) => {
  const { query_sha256, graph_sha256 } = planAutomataCostHandoff(subject);
  return JSON.stringify({ schema_version: supplied.schema_version, query_sha256, graph_sha256, labels });
};
const recover = (subject, labels) => recoverAutomataCostHandoff(subject, pack(subject, labels));

describe("automata witness recovery from checked weighted labels", () => {
  it("recovers the original least-cost word and makes an independently replayable submission", () => {
    const result = recoverAutomataCostHandoff(queryRaw, labelsRaw);
    expect(result).toMatchObject({ status: "recovered", proof_checker_backed: false,
      labels_sha256: sha(labelsRaw), query_sha256: sha(queryRaw), graph_sha256: supplied.graph_sha256,
      claim: { kind: "least_cost", word: ["r","r","t"], cost: "9" },
      target_vertex: 7, path_edge_indices: [0,8,17],
      replay: { status: "replayed", instance: { checks: { claim: { status: "pass", minimum_cost: "9" } } } },
    });
    expect(result).not.toHaveProperty("trust");
    expect(result.replay.submission_sha256).toBe(sha(result.submission_json));
    expect(replayAutomataCostHandoff(queryRaw, result.submission_json)).toEqual(result.replay);
    expect(recoverAutomataCostHandoff(queryRaw, labelsRaw)).toEqual(result);
  });

  it("maps the first actually chosen parallel edge to its symbol through a zero-price cycle", () => {
    const cyclic = JSON.stringify({ schema_version: query.schema_version, alphabet: ["z","a","q"],
      fees: ["0","0","0"],
      left: { start: 0, accepting: [1], transitions: [[1,1,0],[0,0,1]] },
      right: { start: 0, accepting: [], transitions: [[0,0,0]] },
    });
    const labels = [label("0",3), label("0",9)];
    expect(recover(cyclic, labels)).toMatchObject({ status: "recovered", target_vertex: 1,
      path_edge_indices: [0], claim: { kind: "least_cost", word: ["z"], cost: "0" } });
    expect(recover(cyclic, [label("0",3), label("0",3)])).toMatchObject({ status: "rejected",
      weighted_certificate: { failure: { condition: "ranked_tight_predecessor" } } });
  });

  it("selects the smallest vertex only on an exact cost tie", () => {
    const input = { schema_version: query.schema_version, alphabet: ["a","b"], fees: ["4","4"],
      left: { start: 0, accepting: [1,2], transitions: [[1,2],[1,1],[2,2]] },
      right: { start: 0, accepting: [], transitions: [[0,0]] } };
    expect(recover(JSON.stringify(input), [label("0",0), label("4",1), label("4",1)]))
      .toMatchObject({ status: "recovered", target_vertex: 1, claim: { word: ["a"], cost: "4" } });
    const leftCost = "100000000000000039", rightCost = "100000000000000038";
    expect(Number(leftCost)).toBe(Number(rightCost));
    expect(recover(JSON.stringify({ ...input, fees: [leftCost,rightCost] }),
      [label("0",0), label(leftCost,1), label(rightCost,1)]))
      .toMatchObject({ status: "recovered", target_vertex: 2, claim: { word: ["b"], cost: rightCost } });

    const startTie = { schema_version: query.schema_version, alphabet: ["x"], fees: ["0"],
      left: { start: 1, accepting: [0,1], transitions: [[0],[0]] },
      right: { start: 0, accepting: [], transitions: [[0]] } };
    expect(recover(JSON.stringify(startTie), [label("0",1), label("0",0)]))
      .toMatchObject({ status: "recovered", target_vertex: 0, path_edge_indices: [1],
        claim: { kind: "least_cost", word: ["x"], cost: "0" } });
  });

  it("handles a zero-cost empty word and an absence claim without inventing an edge", () => {
    const input = { schema_version: query.schema_version, alphabet: [], fees: [],
      left: { start: 0, accepting: [0], transitions: [[]] },
      right: { start: 0, accepting: [], transitions: [[]] } };
    expect(recover(JSON.stringify(input), [label("0",5)])).toMatchObject({
      status: "recovered", target_vertex: 0, path_edge_indices: [],
      claim: { kind: "least_cost", word: [], cost: "0" },
    });
    expect(recover(JSON.stringify({ ...input, left: input.right }), [label("0",5)])).toMatchObject({
      status: "recovered", target_vertex: null, path_edge_indices: [], claim: { kind: "no_distinguishing_word" },
      replay: { status: "replayed", instance: { theorem: "no_distinguishing_word_of_unreachable_mismatches" } },
    });
  });

  it("does not recover evidence for stale, malformed, or rejected label packets", () => {
    expect(recoverAutomataCostHandoff(queryRaw + " ", labelsRaw)).toMatchObject({
      status: "rejected", error: "query_digest_mismatch",
    });
    expect(recoverAutomataCostHandoff(queryRaw, JSON.stringify({ ...supplied, graph_sha256: "0".repeat(64) })))
      .toMatchObject({ status: "rejected", error: "graph_digest_mismatch" });
    for (const raw of [labelsRaw.replace("null", "9".repeat(310)), JSON.stringify({ ...supplied, claim: {} }),
      JSON.stringify({ ...supplied, schema_version: "truth-harness.automata-cost-handoff-submission.v0" })]) {
      expect(recoverAutomataCostHandoff(queryRaw, raw)).toMatchObject({ status: "invalid", error: "invalid_labels" });
    }
    const incorrect = [...supplied.labels]; incorrect[7] = label("10",3);
    const result = recover(queryRaw, incorrect);
    expect(result).toMatchObject({ status: "rejected", error: "weighted_certificate_rejected",
      weighted_certificate: { failure: { condition: "edge_bound" } } });
    expect(result).not.toHaveProperty("claim");
    expect(result).not.toHaveProperty("submission_json");
  });

  it("exposes predecessor indices only on accepted, opt-in weighted checks", () => {
    const plan = planAutomataCostHandoff(queryRaw);
    const request = { schema_version: "truth-harness.weighted-path-certificate.v0", ...plan.graph, labels: supplied.labels };
    const checked = inspectWeightedPathCertificate(JSON.stringify(request), { withPredecessors: true });
    expect(checked.predecessor_edge_indices).toEqual([null,null,null,null,0,null,null,17,8]);
    expect(inspectWeightedPathCertificate(JSON.stringify(request))).not.toHaveProperty("predecessor_edge_indices");
    const labels = [...supplied.labels]; labels[7] = label("10",3);
    expect(inspectWeightedPathCertificate(JSON.stringify({ ...request, labels }), { withPredecessors: true }))
      .not.toHaveProperty("predecessor_edge_indices");
  });

  it("does not publish a recovered claim if its generated evidence exceeds the replay limit", () => {
    const size = 1000;
    const subject = JSON.stringify({ schema_version: query.schema_version, alphabet: ["a".repeat(64)], fees: ["0"],
      left: { start: 0, accepting: [size - 1], transitions: Array.from({ length: size }, (_, i) => [Math.min(i + 1, size - 1)]) },
      right: { start: 0, accepting: [], transitions: [[0]] } });
    const result = recover(subject, Array.from({ length: size }, (_, i) => label("0",i)));
    expect(result).toMatchObject({ status: "invalid", error: "recovered_claim_not_replayed",
      replay: { status: "invalid" } });
    expect(result).not.toHaveProperty("submission_json");
    expect(result).not.toHaveProperty("claim");
  });

  it("supports exact file and stdin label bytes with conventional exit codes", () => {
    const run = (path, input) => {
      const result = spawnSync(process.execPath, [cli, "recover", file("query"), path],
        { encoding: "utf8", input, timeout: 7000, shell: false, windowsHide: true });
      if (result.error) throw result.error;
      return result;
    };
    const saved = run(file("labels")), stdin = run("-", labelsRaw);
    expect(saved.status, saved.stderr).toBe(0);
    expect(stdin.status, stdin.stderr).toBe(0);
    expect(saved.stdout).toBe(stdin.stdout);
    expect(run("-", JSON.stringify({ ...supplied, query_sha256: "0".repeat(64) })).status).toBe(1);
    expect(run("-", "{}").status).toBe(2);
  });
});
