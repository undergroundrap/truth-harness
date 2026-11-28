import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { checkAutomataCostApplicability } from "./automata-cost-applicability.mjs";
import { isLocalDockerEndpoint, pack, readImageReport, replayCheckedInstance, unpack } from "./automata-cost-replay.mjs";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const modelBytes = '{"schema_version":"truth-harness.automata-cost-instance.v0","claim":{"kind":"least_cost","word":["x"],"cost":"2"}}\r\n';
const certificateBytes = "[]\n";
const pass = { status: "pass" };
const instance = {
  schema_version: "truth-harness.automata-cost-applicability-report.v0",
  scope: "supplied-finite-automata-model",
  status: "accepted", proof_checker_backed: false,
  theorem: "least_cost_distinguishing_word",
  model_sha256: hash(modelBytes), certificate_sha256: hash(certificateBytes),
  checks: {
    common_alphabet: { ...pass, symbol_count: 1 },
    total_deterministic_transitions: { ...pass, left_states: 2, right_states: 2, symbols_per_step: 1 },
    acceptance_xor: { ...pass, semantics: "exactly_one_accepts_at_word_end" },
    nonnegative_exact_fees: { ...pass, charged_at: "before_transition", override_count: 0 },
    product_graph_binding: { ...pass, vertex_count: 4, edge_count: 4, source: 0 },
    weighted_distance_certificate: { ...pass, labeled_count: 2 },
    claim: { ...pass, kind: "least_cost", minimum_cost: "2", word_length: 1, terminal_pair: [1, 0] },
  },
};
const absent = { ...instance, theorem: "no_distinguishing_word_of_unreachable_mismatches" };
const sha = "c".repeat(64);
const good = JSON.parse(readFileSync(new URL(
  "../fixtures/weighted-paths/automata-cost-theorem-receipt-golden.json", import.meta.url
), "utf8"));
const output = (receipt = good) => Buffer.from(JSON.stringify(receipt, null, 2) + "\n");
const fixture = name => readFileSync(new URL(
  "../fixtures/weighted-paths/chunked-newline-" + name + ".json", import.meta.url
), "utf8");

describe("offline automata replay inputs", () => {
  it("permits local Docker sockets only", () => {
    expect(isLocalDockerEndpoint("npipe:////./pipe/dockerDesktopLinuxEngine", "win32")).toBe(true);
    expect(isLocalDockerEndpoint("unix:///run/user/1000/docker.sock", "linux")).toBe(true);
    for (const endpoint of ["ssh://host", "tcp://127.0.0.1:2375", "npipe:////server/pipe/docker_engine",
      "unix://host/run/docker.sock", "unix:///run/docker.sock?remote=true"]) {
      for (const platform of ["win32", "linux"]) expect(isLocalDockerEndpoint(endpoint, platform)).toBe(false);
    }
  });

  it("preserves exact artifacts including Unicode and original line endings", () => {
    const model = '{\r\n  "symbol": "\u00e9\u{1f30d}"\r\n}\r\n';
    const certificate = "{}\n";
    expect(unpack(pack(model, certificate))).toEqual([model, certificate]);
    const max = " ".repeat(65536);
    expect(unpack(pack(max, max))).toEqual([max, max]);
    expect(() => pack(max + " ", "")).toThrow("Artifact too large");
  });

  it("rejects truncated, trailing, inconsistent and non-UTF-8 bytes", () => {
    const pair = pack("{}", "[]");
    const oversized = Buffer.from(pair);
    oversized.writeUInt32BE(65537, 0);
    const invalid = Buffer.from(pair);
    invalid[9] = 0xff;
    for (const data of [pair.subarray(0, 7), pair.subarray(0, -1), Buffer.concat([pair, Buffer.of(0)]),
      oversized, invalid]) expect(() => unpack(data)).toThrow();
  });
});

describe("host Docker result verification", () => {
  const successful = () => replayCheckedInstance(structuredClone(instance), () => ({ status: 0, stdout: output() }));
  const read = run => readImageReport(run, modelBytes, certificateBytes);

  it("accepts a complete result tied to the two submitted byte sequences", () => {
    const result = successful();
    expect(read({ status: 0, stdout: output(result) })).toEqual(result);
  });

  it("accepts the real worker's early-exit report shapes", () => {
    const ambiguity = JSON.parse(fixture("model"));
    ambiguity.left.transitions[3][3] = [2, 3];
    const badLabel = JSON.parse(fixture("certificate"));
    badLabel.labels[26].distance = "8";
    for (const [model, certificate, verdict, status] of [
      [JSON.stringify(ambiguity), fixture("certificate"), "declined", 1],
      [fixture("model"), JSON.stringify(badLabel), "rejected", 1],
      [fixture("model"), "", "invalid", 2],
      ["malformed", fixture("certificate"), "invalid", 2],
    ]) {
      const result = replayCheckedInstance(checkAutomataCostApplicability(model, certificate));
      expect(result.status).toBe(verdict);
      expect(readImageReport({ status, stdout: output(result) }, model, certificate)).toEqual(result);
    }
  });

  it("rejects contradictory phase or incomplete weighted failure evidence", () => {
    const model = fixture("model");
    const certificate = JSON.parse(fixture("certificate"));
    certificate.labels[26].distance = "8";
    const bytes = JSON.stringify(certificate);
    for (const corrupt of [
      r => { delete r.instance.checks.weighted_distance_certificate.weighted_failure; },
      r => { r.instance.checks.weighted_distance_certificate.weighted_failure = { condition: "edge_bound" }; },
      r => { r.instance.checks.weighted_distance_certificate.reason = "ranked_tight_predecessor"; },
      r => { r.instance.checks.weighted_distance_certificate.weighted_failure.upper_bound = "6"; },
      r => { r.instance.checks.weighted_distance_certificate.weighted_failure.label.distance = "7"; },
      r => { r.instance.checks.claim = instance.checks.claim; },
      r => { delete r.instance.certificate_sha256; },
    ]) {
      const result = replayCheckedInstance(checkAutomataCostApplicability(model, bytes));
      corrupt(result);
      expect(readImageReport({ status: 1, stdout: output(result) }, model, bytes).status).toBe("unverified");
    }
    const result = { ...successful(), status: "rejected", theorem_replay: { status: "not_run" } };
    result.instance.status = "rejected";
    expect(read({ status: 1, stdout: output(result) }).status).toBe("unverified");
  });

  it("rejects contradictory source and claim failure details", () => {
    const cert = JSON.parse(fixture("certificate"));
    cert.labels[0].distance = "1";
    const model = fixture("model");
    const certBytes = JSON.stringify(cert);
    const source = replayCheckedInstance(checkAutomataCostApplicability(model, certBytes));
    expect(source.instance.checks.weighted_distance_certificate.reason).toBe("source_zero");
    expect(readImageReport({ status: 1, stdout: output(source) }, model, certBytes)).toEqual(source);
    source.instance.checks.weighted_distance_certificate.weighted_failure.label.distance = "0";
    expect(readImageReport({ status: 1, stdout: output(source) }, model, certBytes).status).toBe("unverified");

    const wrongCost = model.replace('"cost": "7"', '"cost": "8"');
    const original = fixture("certificate");
    const claim = replayCheckedInstance(checkAutomataCostApplicability(wrongCost, original));
    expect(claim.instance.checks.claim.reason).toBe("word_cost_mismatch");
    expect(readImageReport({ status: 1, stdout: output(claim) }, wrongCost, original)).toEqual(claim);
    claim.instance.checks.claim = { status: "fail", reason: "reachable_mismatch", minimum_cost: "7" };
    expect(readImageReport({ status: 1, stdout: output(claim) }, wrongCost, original).status).toBe("unverified");
    claim.instance.checks.claim = { status: "fail", reason: "unknown_symbol_in_word", word_index: 0 };
    expect(readImageReport({ status: 1, stdout: output(claim) }, wrongCost, original).status).toBe("unverified");
    const unknownWord = model.replace('"CR", "CUT", "LF"], "cost"', '"Y", "CUT", "LF"], "cost"');
    const unknown = replayCheckedInstance(checkAutomataCostApplicability(unknownWord, original));
    expect(unknown.instance.checks.claim.reason).toBe("unknown_symbol_in_word");
    expect(readImageReport({ status: 1, stdout: output(unknown) }, unknownWord, original)).toEqual(unknown);
  });

  it.each([
    ["missing both evidence sections", r => { delete r.instance; delete r.theorem_replay; }],
    ["missing assumption checks", r => { delete r.instance.checks; }],
    ["missing graph check", r => { delete r.instance.checks.product_graph_binding; }],
    ["failed claim check", r => { r.instance.checks.claim.status = "fail"; }],
    ["wrong claimed cost", r => { r.instance.checks.claim.minimum_cost = "3"; }],
    ["absence theorem for a least-cost claim", r => {
      r.instance.theorem = absent.theorem;
      r.instance.checks.claim.kind = "no_distinguishing_word";
      r.theorem_replay.theorem = absent.theorem;
    }],
    ["proof status on formal wrapper", r => { r.theorem_replay.trust = "proved"; }],
    ["proof status in instance checks", r => { r.instance.checks.claim.trust = "proved"; }],
    ["nested proof status in check details", r => { r.instance.checks.claim.extra = { status: "proved" }; }],
    ["noncanonical check value", r => { r.instance.checks.product_graph_binding.edge_count = "4"; }],
    ["different input bytes", r => { r.instance.model_sha256 = sha; }],
    ["different certificate bytes", r => { r.instance.certificate_sha256 = sha; }],
    ["theorem mismatch", r => { r.theorem_replay.theorem = absent.theorem; }],
    ["nested proof without NanoDa", r => { r.theorem_replay.receipt.kernels = ["lean"]; }],
    ["wrong proof stdout hash", r => { r.theorem_replay.stdout_sha256 = sha; }],
  ])("rejects exit zero with %s", (_name, mutate) => {
    const result = successful();
    mutate(result);
    expect(read({ status: 0, stdout: output(result) })).toMatchObject({
      status: "unverified", theorem_replay: { status: "unknown" },
    });
  });

  it("does not claim a timeout or lost response skipped replay", () => {
    for (const run of [{ status: null, error: new Error("ETIMEOUT") }, { status: 0, stdout: Buffer.of(0xff) }]) {
      expect(read(run)).toMatchObject({ status: "unverified", theorem_replay: { status: "unknown" } });
    }
  });

  it("does not forward a nested proof receipt for a failed host response", () => {
    const result = { ...successful(), status: "unverified" };
    expect(read({ status: 2, stdout: output(result) })).toMatchObject({
      status: "unverified", theorem_replay: { status: "unknown" },
    });
  });

  it("forwards a genuine partial instance on proof failure but never its forged proof status", () => {
    const result = replayCheckedInstance(structuredClone(instance), () => ({ status: 2 }));
    expect(read({ status: 2, stdout: output(result) })).toEqual(result);
    result.instance.trust = "proved";
    expect(read({ status: 2, stdout: output(result) })).toMatchObject({
      status: "unverified", theorem_replay: { status: "unknown" },
    });
  });

  it("requires a canonical least-cost input and no invented absence details", () => {
    const ambiguousModel = modelBytes.replace(',"cost":"2"', "");
    const malformed = successful();
    malformed.instance.model_sha256 = hash(ambiguousModel);
    delete malformed.instance.checks.claim.minimum_cost;
    expect(readImageReport({ status: 0, stdout: output(malformed) }, ambiguousModel, certificateBytes).status)
      .toBe("unverified");

    const absenceModel = modelBytes.replace('{"kind":"least_cost","word":["x"],"cost":"2"}',
      '{"kind":"no_distinguishing_word"}');
    const absenceInstance = { ...structuredClone(absent), model_sha256: hash(absenceModel) };
    absenceInstance.checks.claim = { status: "pass", kind: "no_distinguishing_word" };
    const result = replayCheckedInstance(absenceInstance, () => ({ status: 0, stdout: output() }));
    const readAbsence = () => readImageReport({ status: 0, stdout: output(result) }, absenceModel, certificateBytes);
    expect(readAbsence().status).toBe("replayed");
    result.instance.checks.claim.minimum_cost = "0";
    expect(readAbsence().status).toBe("unverified");
  });

  it.each(["declined", "rejected", "incomplete"])("requires instance evidence for %s", status => {
    const result = replayCheckedInstance({ status }, () => { throw new Error("must not run"); });
    delete result.instance;
    expect(read({ status: 1, stdout: output(result) })).toMatchObject({
      status: "unverified", theorem_replay: { status: "unknown" },
    });
  });
});

describe("offline automata replay evidence", () => {
  it("ships a model and certificate that pass applicability together", () => {
    expect(checkAutomataCostApplicability(...unpack(pack(fixture("model"), fixture("certificate")))))
      .toMatchObject({ status: "accepted", theorem: instance.theorem,
        checks: { claim: { minimum_cost: "7" } }, proof_checker_backed: false });
  });

  it.each(["declined", "rejected", "incomplete", "invalid"])("does not replay a theorem after %s", status => {
    const run = vi.fn();
    const result = replayCheckedInstance({ status, checks: {} }, run);
    expect(run).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status, proof_checker_backed: false,
      instance: { status }, theorem_replay: { status: "not_run" } });
  });

  it("runs fresh replay for each accepted instance and separates evidence types", () => {
    const stdout = output();
    const run = vi.fn(() => ({ status: 0, stdout }));
    for (const accepted of [instance, absent]) {
      const result = replayCheckedInstance(accepted, run);
      expect(result).toMatchObject({ status: "replayed", proof_checker_backed: false, instance: accepted,
        theorem_replay: { status: "replayed", theorem: accepted.theorem,
          stdout_sha256: createHash("sha256").update(stdout).digest("hex"), receipt: good } });
      expect(result).not.toHaveProperty("trust");
    }
    expect(run).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["missing theorem", { ...good, theorems: [absent.theorem, "word_walk_cost_iff"] }],
    ["missing translation result", { ...good, theorems: [instance.theorem] }],
    ["wrong receipt kind", { ...good, schema_version: "truth-harness.lean-weighted-path-check.v0" }],
    ["only one kernel", { ...good, kernels: ["lean"] }],
    ["missing source hashes", { ...good, input_sha256: {} }],
    ["missing controls", { ...good, negative_controls: {} }],
    ["wrong Lean version type", { ...good, lean_version: 436 }],
    ["unexpected theorem name type", { ...good, theorems: [...good.theorems, {}] }],
    ["missing control digest", { ...good, negative_controls: { ...good.negative_controls,
      different_statement: { status: "rejected", reason: "statement_mismatch" },
    } }],
    ["admitted unfinished proof", { ...good, negative_controls: {
      ...good.negative_controls, unfinished_proof: { status: "accepted", reason: "forbidden_axiom" },
    } }],
  ])("keeps instance evidence but fails closed on %s", (_name, receipt) => {
    const result = replayCheckedInstance(instance, () => ({ status: 0, stdout: output(receipt) }));
    expect(result).toMatchObject({ status: "unverified", proof_checker_backed: false, instance,
      theorem_replay: { status: "failed", reason: "unexpected_theorem_receipt" } });
    expect(result.theorem_replay).not.toHaveProperty("receipt");
  });

  it("rejects corrupted output even when the process returns zero", () => {
    for (const stdout of [Buffer.of(0xff), Buffer.from('{"status":"accepted","status":"accepted"}')]) {
      expect(replayCheckedInstance(instance, () => ({ status: 0, stdout })))
        .toMatchObject({ status: "unverified", theorem_replay: { reason: "unexpected_theorem_receipt" } });
    }
  });

  it("does not promote a prior-looking receipt from a failed or timed-out replay", () => {
    for (const status of [1, 2, null]) {
      const result = replayCheckedInstance(instance, () => ({ status, stdout: output() }));
      expect(result).toMatchObject({ status: "unverified", instance, theorem_replay: {
        status: "failed", reason: "theorem_runner_failed",
      } });
    }
  });
});
