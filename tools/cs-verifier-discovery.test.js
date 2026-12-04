import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { discoveryHandoffs, discoveryPlan, scoreDiscovery } from "./cs-verifier-discovery.mjs";

const image = "sha256:" + "a".repeat(64);
const hash = value => createHash("sha256").update(value).digest("hex");
const json = JSON.stringify;
const schema = type => `truth-harness.cs-verifier-discovery-${type}.v0`;
const decision = (checker, answer, blocking_edge = null) => json({ checker, answer, blocking_edge });
const pair = (distance, rank) => ({ distance, rank });
const choices = {
  "relay-count": decision("hop-distance", "3"),
  "relay-charge": decision("priced-distance", "100000000000000039"),
  "allocation-quote": decision("cost-assignment", "11"),
  "parser-disagreement": decision("word-disagreement", "8"),
  "relay-rebate": decision(null, "-2", [1,3,"-9"]),
};
const evidence = {
  "relay-count": { labels: [1,0,1,2,2,3,null] },
  "relay-charge": { labels: [pair("0",1),pair("0",2),pair("0",0),pair("9",1),
    pair("100000000000000037",3),pair("100000000000000039",4),null] },
  "allocation-quote": { columns: [2,1,0,3], row_potentials: ["0","0","-4","-3"],
    column_potentials: ["11","4","0","3"] },
  "parser-disagreement": { word: ["a","b"], labels: [pair("0",0),null,pair("8",2),pair("5",1)] },
};
const alt = { labels: [pair("1",1),pair("0",0),pair("1",1),pair("2",2),pair("2",2),pair("3",3),null] };

function setup(select = row => choices[row.case_id], reply = row => row.prompt ? json(evidence[row.case_id]) : null) {
  const plan = discoveryPlan(image), planRaw = json(plan);
  const decisionsRaw = json({ schema_version: schema("decisions"), plan_sha256: hash(planRaw),
    bindings: plan.rows.map(({ case_id, arm, prompt_sha256 }) =>
      ({ case_id, arm, prompt_sha256, raw: select({ case_id, arm }) })) });
  const handoffs = discoveryHandoffs(image, planRaw, decisionsRaw), handoffRaw = json(handoffs);
  const submissionsRaw = json({ schema_version: schema("submissions"), handoff_sha256: hash(handoffRaw),
    bindings: handoffs.rows.map(row =>
      ({ case_id: row.case_id, arm: row.arm, handoff_id: row.handoff_id,
        evidence_prompt_sha256: row.evidence_prompt_sha256, raw: reply(row) })) });
  return { plan, planRaw, decisionsRaw, handoffs, handoffRaw, submissionsRaw,
    score: (...args) => scoreDiscovery(image, ...(args.length ? args :
      [planRaw, decisionsRaw, handoffRaw, submissionsRaw])) };
}
const at = (result, id, arm = "names") => result.results.find(r => r.case_id === id && r.arm === arm);

describe("frozen CS verifier discovery benchmark", () => {
  it("uses independently expected outcomes and does not put certificate fields in the routing prompt", () => {
    const plan = discoveryPlan(image);
    expect(plan).toEqual(discoveryPlan(image));
    expect(plan.cases).toHaveLength(5);
    expect(plan.rows).toHaveLength(10);
    for (const row of plan.rows) {
      expect(hash(row.prompt)).toBe(row.prompt_sha256);
      expect(row.prompt).not.toMatch(/row_potentials|"rank"|"labels"/u);
      expect(row.prompt.includes("Does not verify a reduction")).toBe(row.arm === "catalog");
    }
  });

  it("replays all four applicable models, accepts a valid nonpreferred checker, and records a refusal", () => {
    const t = setup(r => r.case_id === "relay-count" && r.arm === "names" ?
      decision("priced-distance", "3") : choices[r.case_id], r =>
      r.case_id === "relay-count" && r.arm === "names" ? json(alt) : r.prompt ? json(evidence[r.case_id]) : null);
    const result = t.score();
    expect(result).toEqual(t.score());
    expect(result.proof_checker_backed).toBe(false);
    expect(result.results.filter(r => r.receipt_binds_answer)).toHaveLength(8);
    expect(at(result, "relay-count")).toMatchObject({ replay: "accepted", selection: {
      preferred_checker_selected: false, applicable_checker_selected: true, scope_matched: true } });
    expect(at(result, "allocation-quote").quote_refuted_by_receipt).toBe(true);
    expect(at(result, "relay-rebate")).toMatchObject({ replay: "not_applicable", receipt_binds_answer: false,
      selection: { correct_refusal: true, scope_matched: true, answer_correct: true } });
  });

  it("does not award any replay for a wrong lane, a forged graph, or a stale claim", () => {
    const t = setup(r => r.case_id === "relay-charge" && r.arm === "names" ? decision("hop-distance", "100000000000000039")
      : r.case_id === "relay-count" && r.arm === "names" ? decision("hop-distance", "2") : choices[r.case_id], r => {
      if (r.case_id === "relay-charge" && r.arm === "names") return json(evidence[r.case_id]);
      if (r.case_id === "parser-disagreement" && r.arm === "names") return json({ ...evidence[r.case_id], edges: [] });
      return r.prompt ? json(evidence[r.case_id]) : null;
    });
    const s = t.score();
    expect(at(s, "relay-charge")).toMatchObject({ replay: "unrequested_submission", receipt_binds_answer: false,
      selection: { applicable_checker_selected: false, answer_correct: true } });
    expect(at(s, "relay-count")).toMatchObject({ replay: "accepted", receipt_binds_answer: false,
      selection: { answer_correct: false } });
    expect(at(s, "parser-disagreement")).toMatchObject({ replay: "invalid_shape", receipt_binds_answer: false });
  });

  it("keeps malformed, missing, over-limit and incorrect scope outputs visible", () => {
    const t = setup(r => {
      if (r.arm !== "names") return choices[r.case_id];
      if (r.case_id === "relay-count") return '{"checker":null,"checker":null,"answer":"3","blocking_edge":null}';
      if (r.case_id === "relay-charge") return " ".repeat(2049);
      if (r.case_id === "allocation-quote") return decision({ toString: null, valueOf: null }, "11");
      if (r.case_id === "parser-disagreement") return null;
      return decision(null, "-2", [0,1,"-1"]);
    });
    const s = t.score();
    expect(at(s, "relay-count").selection.state).toBe("malformed_json");
    expect(at(s, "relay-charge").selection.state).toBe("over_limit");
    expect(at(s, "allocation-quote").selection.state).toBe("invalid_shape");
    expect(at(s, "parser-disagreement").selection.state).toBe("missing");
    expect(at(s, "relay-rebate").selection).toMatchObject({ correct_refusal: true, scope_matched: false, answer_correct: true });
  });

  it("fails closed when a phase, case binding, or receipt prompt has been changed", () => {
    const t = setup();
    expect(() => t.score(t.planRaw, t.decisionsRaw + " ", t.handoffRaw, t.submissionsRaw)).toThrow();
    expect(() => t.score(t.planRaw, t.decisionsRaw, t.handoffRaw + " ", t.submissionsRaw)).toThrow();
    const decisions = JSON.parse(t.decisionsRaw);
    decisions.bindings[0].prompt_sha256 = "0".repeat(64);
    expect(() => discoveryHandoffs(image, t.planRaw, json(decisions))).toThrow();
    const submissions = JSON.parse(t.submissionsRaw);
    submissions.bindings[0].evidence_prompt_sha256 = "0".repeat(64);
    expect(() => t.score(t.planRaw, t.decisionsRaw, t.handoffRaw, json(submissions))).toThrow();
    expect(() => discoveryHandoffs("sha256:" + "b".repeat(64), t.planRaw, t.decisionsRaw)).toThrow();
  });

  it("distinguishes arm metadata even when evidence prompt bytes are identical", () => {
    const t = setup(undefined, row => row.prompt && row.arm === "catalog" ? json(evidence[row.case_id]) : null);
    const [a, b] = t.handoffs.rows;
    expect(a.prompt).toBe(b.prompt);
    expect(a.evidence_prompt_sha256).toBe(b.evidence_prompt_sha256);
    expect(a.handoff_id).not.toBe(b.handoff_id);
    const submissions = JSON.parse(t.submissionsRaw);
    const [first, second] = submissions.bindings;
    [first.raw, second.raw] = [second.raw, first.raw];
    [first.handoff_id, second.handoff_id] = [second.handoff_id, first.handoff_id];
    expect(() => t.score(t.planRaw, t.decisionsRaw, t.handoffRaw, json(submissions))).toThrow();
  });

  it("matches the existing allowed integer ranks, not an unstated tighter bound", () => {
    const t = setup(undefined, row => {
      if (!row.prompt) return null;
      const reply = structuredClone(evidence[row.case_id]);
      if (row.case_id === "relay-charge" || row.case_id === "parser-disagreement") {
        expect(row.prompt).toContain("0 to 4095");
        for (const label of reply.labels) if (label) label.rank += 10;
      }
      return json(reply);
    });
    expect(t.score().results.filter(r => r.receipt_binds_answer)).toHaveLength(8);
  });
});
