import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { checkAutomataCostApplicability } from "./automata-cost-applicability.mjs";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const fixtureUrl = new URL("../fixtures/weighted-paths/chunked-newline-model.json", import.meta.url);
const modelRaw = readFileSync(fixtureUrl, "utf8");
const sample = JSON.parse(modelRaw);
const producer = fileURLToPath(new URL("../fixtures/weighted-paths/produce_labels.py", import.meta.url));
const cli = fileURLToPath(new URL("./automata-cost-applicability.mjs", import.meta.url));
const digest = text => createHash("sha256").update(text).digest("hex");

function run(executable, args, input) {
  const output = spawnSync(executable, args, {
    input, timeout: 7000, killSignal: "SIGKILL", maxBuffer: 64 * 1024,
    windowsHide: true, shell: false, encoding: "utf8"
  });
  if (output.error) throw output.error;
  return output;
}

function produce(graph) {
  const output = run("python", ["-I", producer], JSON.stringify(graph) + "\n");
  expect(output.status, output.stderr).toBe(0);
  return output.stdout;
}

// Separately encode the test transition tables and use the existing Python producer.
function product({ left, right, fees, alphabet, fee_overrides = [] }) {
  const n = right.transitions.length;
  return {
    vertex_count: left.transitions.length * n, source: left.start * n + right.start,
    edges: left.transitions.flatMap((rowL, l) => right.transitions.flatMap((rowR, r) => rowL.map(
      (targetL, a) => [l * n + r, targetL * n + rowR[a],
        fee_overrides.find(([p, q, s]) => p === l && q === r && s === alphabet[a])?.[3] ?? fees[a]]))),
  };
}
let fixtureCertificate;
beforeAll(() => { fixtureCertificate = produce(product(sample)); });
const check = (model, cert) => checkAutomataCostApplicability(JSON.stringify(model), cert);

describe("automata theorem applicability", () => {
  it("binds both exact artifacts and checks each obligation for a decoder regression model", () => {
    const result = checkAutomataCostApplicability(modelRaw, fixtureCertificate);
    expect(result).toMatchObject({
      status: "accepted", proof_checker_backed: false,
      theorem: "least_cost_distinguishing_word",
      model_sha256: digest(modelRaw), certificate_sha256: digest(fixtureCertificate),
      checks: {
        common_alphabet: { symbol_count: 4 },
        total_deterministic_transitions: { left_states: 6, right_states: 6, symbols_per_step: 1 },
        acceptance_xor: { semantics: "exactly_one_accepts_at_word_end" },
        nonnegative_exact_fees: { charged_at: "before_transition", override_count: 0 },
        product_graph_binding: { vertex_count: 36, edge_count: 144, source: 0 },
        weighted_distance_certificate: { labeled_count: 8 },
        claim: { minimum_cost: "7", terminal_pair: [4, 2], word_length: 3 },
      },
    });
    expect(Object.values(result.checks).map(check => check.status)).toEqual(Array(7).fill("pass"));
    expect(result).not.toHaveProperty("trust");
    expect(checkAutomataCostApplicability(modelRaw, fixtureCertificate)).toEqual(result);
  });

  it("diagnoses the exact nondeterministic cell even if other cells use singleton arrays", () => {
    const model = structuredClone(sample);
    model.left.transitions = model.left.transitions.map(row => row.map(q => [q]));
    model.left.transitions[3][3] = [2, 3];
    expect(check(model, "not needed")).toMatchObject({ status: "declined", checks: {
      total_deterministic_transitions: { status: "fail", reason: "multiple_successors", side: "left", row: 3, column: 3 },
      product_graph_binding: { status: "not_checked" },
    } });
  });

  it.each([
    ["empty symbol", m => { m.alphabet[0] = ""; }, "common_alphabet", "expected_distinct_nonempty_symbol_ids"],
    ["duplicate symbol", m => { m.alphabet[0] = "LF"; }, "common_alphabet", "expected_distinct_nonempty_symbol_ids"],
    ["partial row", m => { m.right.transitions[0].pop(); }, "total_deterministic_transitions", "symbol_count_mismatch"],
    ["invalid target", m => { m.right.transitions[1][0] = 99; }, "total_deterministic_transitions", "expected_one_in_range_state"],
    ["invalid start", m => { m.left.start = 6; }, "total_deterministic_transitions", "start_outside_machine"],
    ["invalid accepting state", m => { m.left.accepting.push(6); }, "acceptance_xor", "accepting_state_outside_machine"],
    ["negative fee", m => { m.fees[0] = "-1"; }, "nonnegative_exact_fees", "expected_one_canonical_natural_fee_per_symbol"],
    ["number fee", m => { m.fees[0] = 2; }, "nonnegative_exact_fees", "expected_one_canonical_natural_fee_per_symbol"],
    ["duplicate override", m => { m.fee_overrides = [[0,0,"CR","1"],[0,0,"CR","2"]]; }, "nonnegative_exact_fees", "duplicate_fee_override"],
    ["invalid override", m => { m.fee_overrides = [[6,0,"CR","0"]]; }, "nonnegative_exact_fees", "invalid_fee_override"],
  ])("declines %s before asking for evidence", (_name, mutate, condition, reason) => {
    const model = structuredClone(sample);
    mutate(model);
    expect(check(model)).toMatchObject({ status: "declined", checks: { [condition]: { status: "fail", reason } } });
  });

  it("passes model assumptions but stays incomplete without a certificate", () => {
    const result = check(sample);
    expect(result).toMatchObject({ status: "incomplete", needed: "weighted_path_certificate",
      checks: { nonnegative_exact_fees: { status: "pass" }, product_graph_binding: { status: "not_checked" } } });
    expect(result).not.toHaveProperty("theorem");
    expect(result).not.toHaveProperty("certificate_sha256");
  });

  it("rejects a certificate accepted by the checker for a different fee schedule", () => {
    const graph = product(sample);
    graph.edges[0][2] = "8";
    const altered = produce(graph);
    expect(checkWeightedPathCertificate(altered).status).toBe("accepted");
    expect(check(sample, altered)).toMatchObject({ status: "rejected", checks: {
      product_graph_binding: { status: "fail", reason: "product_edge_mismatch", edge_index: 0 },
      weighted_distance_certificate: { status: "not_checked" },
    } });
  });

  it("rejects a graph with an omitted ordered edge or swapped edge order", () => {
    const graph = product(sample);
    const deleted = produce({ ...graph, edges: graph.edges.slice(1) });
    const [first, second, ...rest] = graph.edges;
    const swapped = produce({ ...graph, edges: [second, first, ...rest] });
    expect(check(sample, deleted).checks.product_graph_binding.reason).toBe("graph_dimensions_or_source_mismatch");
    expect(check(sample, swapped).checks.product_graph_binding.reason).toBe("product_edge_mismatch");
  });

  it("binds the graph before rejecting an unsound label", () => {
    const bad = JSON.parse(fixtureCertificate);
    bad.labels[26].distance = "8";
    expect(check(sample, JSON.stringify(bad))).toMatchObject({ status: "rejected", checks: {
      product_graph_binding: { status: "pass" },
      weighted_distance_certificate: { status: "fail", reason: "edge_bound" },
      claim: { status: "not_checked" },
    } });
  });

  it("checks pre-transition overrides, zero cycles and exact costs above the Number range", () => {
    const model = { ...sample,
      fee_overrides: [[0,0,"CR","9007199254740993"],[0,0,"X","0"],[3,3,"CUT","0"],[2,3,"LF","0"]],
      claim: { ...sample.claim, cost: "9007199254740993" },
    };
    const cert = produce(product(model));
    expect(check(model, cert)).toMatchObject({ status: "accepted", checks: {
      nonnegative_exact_fees: { override_count: 4 }, claim: { minimum_cost: "9007199254740993" },
    } });
    expect(check({ ...model, claim: { ...model.claim, cost: "9007199254740992" } }, cert)
      .checks.claim.reason).toBe("word_cost_mismatch");
  });

  it.each([
    [{ kind: "least_cost", word: ["X","CR","CUT","LF"], cost: "8" }, "word_not_minimal"],
    [{ kind: "least_cost", word: ["CR","CUT","LF"], cost: "8" }, "word_cost_mismatch"],
    [{ kind: "least_cost", word: ["CR","LF"], cost: "4" }, "word_does_not_distinguish"],
    [{ kind: "least_cost", word: ["Y"], cost: "1" }, "unknown_symbol_in_word"],
    [{ kind: "no_distinguishing_word" }, "reachable_mismatch"],
  ])("rejects a false claim with a valid certificate: %j", (claim, reason) => {
    expect(check({ ...sample, claim }, fixtureCertificate)).toMatchObject({
      status: "rejected", checks: { weighted_distance_certificate: { status: "pass" }, claim: { status: "fail", reason } },
    });
  });

  it("certifies no distinguishing word for equivalent machines", () => {
    const model = { ...sample, right: sample.left, claim: { kind: "no_distinguishing_word" } };
    expect(check(model, produce(product(model)))).toMatchObject({
      status: "accepted", theorem: "no_distinguishing_word_of_unreachable_mismatches",
    });
  });

  it("accepts the empty word at cost zero even when the alphabet is empty", () => {
    const left = { start: 1, accepting: [1], transitions: [[], []] };
    const right = { start: 0, accepting: [], transitions: [[], []] };
    const model = { ...sample, alphabet: [], fees: [], left, right,
      claim: { kind: "least_cost", word: [], cost: "0" } };
    expect(check(model, produce(product(model)))).toMatchObject({
      status: "accepted", checks: {
        product_graph_binding: { source: 2 }, claim: { word_length: 0, minimum_cost: "0" },
      },
    });
  });

  it("does not accept prior reports as evidence", () => {
    const prior = JSON.stringify(check(sample, fixtureCertificate));
    expect(check(sample, prior)).toMatchObject({ status: "invalid", checks: {
      product_graph_binding: { status: "fail", reason: "invalid_weighted_certificate" },
    } });
  });

  it.each([
    text => text.replace('"start": 0', '"start": 0, "start": 1'),
    text => text.replace('"start": 0', '"start": 0e0'),
    text => text.replace('"start": 0', '"start": 0, "__proto__": {}'),
    text => text.replace('"kind": "least_cost"', '"kind": "least_cost", "trust": "proved"'),
    text => text.replace("instance.v0", "instance.v1"),
    () => " ".repeat(65537),
  ])("fails closed on malformed or ambiguous model bytes", mutate => {
    expect(checkAutomataCostApplicability(mutate(modelRaw))).toMatchObject({ status: "invalid", error: "invalid_model" });
  });

  it("uses stable JSON, UTF-8 stdin and separate exit statuses", () => {
    const valid = run(process.execPath, [cli, fileURLToPath(fixtureUrl), "-"], fixtureCertificate);
    expect(valid.status, valid.stderr).toBe(0);
    expect(JSON.parse(valid.stdout)).toEqual(checkAutomataCostApplicability(modelRaw, fixtureCertificate));
    const next = run(process.execPath, [cli, "-"], modelRaw);
    expect(next.status).toBe(1);
    expect(JSON.parse(next.stdout).status).toBe("incomplete");
    const bad = run(process.execPath, [cli, "-"], Buffer.from([0xff]));
    expect(bad.status).toBe(2);
    expect(JSON.parse(bad.stdout)).toMatchObject({ status: "invalid", error: "input_read_failed" });
    expect(run(process.execPath, [cli, "-", "-"], "").status).toBe(2);
  });
});
