import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const sampleUrl = new URL("../docs/examples/weighted-path-certificate-valid.json", import.meta.url);
const producer = fileURLToPath(new URL("../fixtures/weighted-paths/produce_labels.py", import.meta.url));
const cli = fileURLToPath(new URL("./weighted-path-certificate.mjs", import.meta.url));
const sample = JSON.parse(readFileSync(sampleUrl, "utf8"));
const check = input => checkWeightedPathCertificate(JSON.stringify(input));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function run(executable, args, input) {
  const result = spawnSync(executable, args, {
    input, timeout: 7000, killSignal: "SIGKILL", maxBuffer: 2 * 1024 * 1024,
    windowsHide: true, shell: false
  });
  if (result.error) throw result.error;
  return result;
}

function runCli(args, input, exit) {
  const output = run(process.execPath, [cli, ...args], input);
  const stdout = output.stdout.toString("utf8");
  expect(output.status, output.stderr.toString("utf8") || stdout).toBe(exit);
  const report = JSON.parse(stdout);
  expect(report.schema_version).toBe("truth-harness.weighted-path-certificate-report.v0");
  expect(report.proof_checker_backed).toBe(false);
  expect(report).not.toHaveProperty("trust");
  return report;
}

function referenceCertificates(graphs) {
  const input = Buffer.from(graphs.map(graph => JSON.stringify(graph)).join("\n") + "\n");
  const output = run("python", ["-I", producer], input);
  expect(output.status, output.stderr.toString("utf8")).toBe(0);
  return output.stdout;
}

function certificateFrames(bytes) {
  const frames = [];
  for (let offset = 0; offset < bytes.length;) {
    const newline = bytes.indexOf(0x0a, offset);
    if (newline <= offset) throw new Error("Expected a nonempty LF-terminated certificate frame");
    frames.push(bytes.subarray(offset, newline + 1));
    offset = newline + 1;
  }
  return frames;
}

const decodeFrame = bytes => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);

describe("weighted shortest-path certificate conditions", () => {
  it("accepts a reachable zero-cost cycle, parallel edges, a loop and unreachable vertices", () => {
    const raw = JSON.stringify(sample);
    expect(checkWeightedPathCertificate(raw)).toMatchObject({ status: "accepted",
      request_sha256: digest(raw), proof_checker_backed: false, labeled_count: 5, unlabeled_count: 2 });
    const shifted = structuredClone(sample);
    for (const label of shifted.labels) if (label) label.rank += 2;
    expect(check(shifted).status).toBe("accepted");
  });

  it("checks the source before any edge or rank", () => {
    for (const label of [null, { distance: "1", rank: 0 }]) {
      const bad = structuredClone(sample);
      bad.labels[0] = label;
      expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "source_zero", vertex: 0, label } });
    }
  });

  it("requires reachability closure from a labeled zero-cost successor", () => {
    const bad = structuredClone(sample);
    bad.labels[1] = null;
    expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "edge_bound",
      reason: "unlabeled_successor", edge_index: 0, from: 0, to: 1, upper_bound: "0" } });
  });

  it("rejects an overestimate above the safe integer range exactly", () => {
    const bad = structuredClone(sample);
    bad.labels[3].distance = "9007199254740994";
    expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "edge_bound",
      reason: "bound_exceeded", edge_index: 5, upper_bound: "9007199254740993" } });
  });

  it("rejects a too-short claim even if Number would round the edge cost to that claim", () => {
    const bad = structuredClone(sample);
    bad.labels[3].distance = "9007199254740992";
    bad.labels[4].distance = "9007199254740999";
    expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "ranked_tight_predecessor", vertex: 3 } });
  });

  it("requires strict rank decrease on the tight predecessor of a reachable vertex", () => {
    const bad = structuredClone(sample);
    bad.labels[2].rank = bad.labels[1].rank;
    expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "ranked_tight_predecessor", vertex: 2 } });
  });

  it.each([[0,0,5], [1,2,5], [2,1,6]])("cannot use a detached zero-cycle as evidence (%i, %i)", (a, b, vertex) => {
    const bad = structuredClone(sample);
    bad.labels[5] = { distance: "0", rank: a };
    bad.labels[6] = { distance: "0", rank: b };
    expect(check(bad)).toMatchObject({ status: "rejected", failure: { condition: "ranked_tight_predecessor", vertex } });
  });

  it("handles intermediate sums wider than the input decimal bound", () => {
    const max = "9".repeat(128);
    expect(check({ schema_version: sample.schema_version, vertex_count: 2, source: 0,
      edges: [[0,1,max], [1,1,max]], labels: [{ distance: "0", rank: 0 }, { distance: max, rank: 1 }] })
      .status).toBe("accepted");
  });

  it.each([
    ["unknown schema", v => { v.schema_version = "unknown"; }, /schema_version/],
    ["source outside graph", v => { v.source = 7; }, /source must be a vertex/],
    ["edge outside graph", v => { v.edges[0][1] = 7; }, /edges.0 must name existing/],
    ["too few labels", v => { v.labels.pop(); }, /one entry per vertex/],
    ["missing rank", v => { delete v.labels[1].rank; }, /labels.1.rank/],
    ["rank outside bound", v => { v.labels[1].rank = 4096; }, /labels.1.rank/],
    ["unknown nested field", v => { v.labels[1].proved = true; }, /unrecognized_keys/],
    ["prototype-like nested field", v => { Object.defineProperty(v.labels[1], "__proto__", { value: {}, enumerable: true }); }, /unrecognized_keys/],
    ["unknown report-shaped field", v => { v.proof_checker_backed = true; }, /unrecognized_keys/],
    ["numeric weight", v => { v.edges[0][2] = 0; }, /edges.0.2/],
    ["negative weight", v => { v.edges[0][2] = "-1"; }, /edges.0.2/],
    ["fractional weight", v => { v.edges[0][2] = "0.0"; }, /edges.0.2/],
    ["noncanonical distance", v => { v.labels[1].distance = "01"; }, /labels.1.distance/],
    ["distance with whitespace", v => { v.labels[1].distance = "0\n"; }, /labels.1.distance/],
    ["too many cost digits", v => { v.edges[0][2] = "1".repeat(129); }, /edges.0.2/]
  ])("rejects invalid input: %s", (_name, alter, diagnostic) => {
    const input = structuredClone(sample);
    alter(input);
    expect(() => check(input)).toThrow(diagnostic);
  });

  it("rejects duplicate members and noncanonical numeric tokens before rounding", () => {
    const raw = JSON.stringify(sample);
    expect(() => checkWeightedPathCertificate(raw.replace('"distance":"0"', '"distance":"0","distance":"0"')))
      .toThrow(/Duplicate JSON member/);
    expect(() => checkWeightedPathCertificate(raw.replace('"source":0', '"source":0e0')))
      .toThrow(/canonical nonnegative integer/);
    expect(() => checkWeightedPathCertificate(raw.replace('"rank":1', '"rank":1.0000000000000000001')))
      .toThrow(/canonical nonnegative integer/);
  });
});

describe("weighted certificate CLI and independent Dijkstra", () => {
  it("accepts unchanged Dijkstra stdout bytes and binds them in the receipt", () => {
    const { schema_version: _version, labels: _labels, ...graph } = sample;
    const emitted = referenceCertificates([graph]);
    expect(runCli(["-"], emitted, 0)).toMatchObject({ status: "accepted",
      request_sha256: digest(emitted), labeled_count: 5, unlabeled_count: 2 });
    expect(certificateFrames(emitted)).toHaveLength(1);
    expect(JSON.parse(decodeFrame(emitted))).toEqual(sample);
    const fileBytes = readFileSync(sampleUrl);
    expect(runCli([fileURLToPath(sampleUrl)], undefined, 0).request_sha256).toBe(digest(fileBytes));
  });

  it("preserves byte slices and detects skipped, incomplete or invalid producer records", () => {
    const good = Buffer.from(JSON.stringify(sample) + "\n");
    expect(certificateFrames(good)).toEqual([good]);
    expect(() => certificateFrames(Buffer.concat([good, Buffer.from([0xff])]))).toThrow(/LF-terminated/);
    expect(() => certificateFrames(Buffer.concat([good, Buffer.from([0x0a])]))).toThrow(/nonempty/);
    expect(() => certificateFrames(good.subarray(0, -1))).toThrow(/LF-terminated/);
    expect(() => decodeFrame(certificateFrames(Buffer.from([0xff, 0x0a]))[0])).toThrow();
  });

  it("separates a rejected certificate from invalid arguments, encoding and oversized input", () => {
    const bad = structuredClone(sample);
    bad.labels[2].rank = 0;
    expect(runCli(["-"], JSON.stringify(bad), 1).failure.condition).toBe("ranked_tight_predecessor");
    expect(runCli([], undefined, 2)).toMatchObject({ status: "invalid", error: /Usage:/ });
    expect(runCli(["-"], Buffer.from([0xff]), 2)).toMatchObject({ status: "invalid", error: /UTF-8/i });
    expect(runCli(["-"], Buffer.concat([Buffer.from([0xef,0xbb,0xbf]), Buffer.from(JSON.stringify(sample))]), 2))
      .toMatchObject({ status: "invalid", error: /BOM/ });
    const oversized = " ".repeat(65537);
    expect(runCli(["-"], oversized, 2)).not.toHaveProperty("request_sha256");
    expect(() => checkWeightedPathCertificate(oversized)).toThrow(/65536 bytes/);
  });

  it("agrees with Dijkstra on all 2,187 three-vertex graph/source pairs and rejects 4,374 corruptions", () => {
    const possible = [[0,1], [0,2], [1,0], [1,2], [2,0], [2,1]];
    const graphs = [];
    for (let code = 0; code < 3 ** possible.length; code += 1) {
      const edges = possible.flatMap(([u, v], i) => {
        const trit = Math.floor(code / (3 ** i)) % 3;
        return trit === 0 ? [] : [[u, v, String(trit - 1)]];
      });
      for (let source = 0; source < 3; source += 1) graphs.push({ vertex_count: 3, source, edges });
    }
    const frames = certificateFrames(referenceCertificates(graphs));
    expect(frames).toHaveLength(2187);
    for (const [i, bytes] of frames.entries()) {
      const raw = decodeFrame(bytes);
      const cert = JSON.parse(raw);
      expect({ vertex_count: cert.vertex_count, source: cert.source, edges: cert.edges }).toEqual(graphs[i]);
      expect(checkWeightedPathCertificate(raw)).toMatchObject({ status: "accepted", request_sha256: digest(bytes) });
      for (const [vertex, label] of cert.labels.entries()) {
        if (vertex === cert.source) continue;
        cert.labels[vertex] = label === null ? { distance: "0", rank: 1 }
          : { ...label, distance: String(BigInt(label.distance) + 1n) };
        expect(check(cert).status).toBe("rejected");
        cert.labels[vertex] = label;
      }
    }
  });
});
