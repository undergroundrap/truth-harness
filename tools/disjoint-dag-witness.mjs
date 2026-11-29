import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import {
  dagVertexIndex, dagVertexLimit, inspectDisjointDagQuery, readDagReplayPacket, replayDisjointDagSpectrum
} from "./disjoint-dag-cost-spectrum.mjs";

const witnessVersion = "truth-harness.disjoint-dag-witness.v0";
const maxProbeLimit = 1024;
const pathSchema = z.array(dagVertexIndex).min(1).max(dagVertexLimit);
const witnessSchema = z.strictObject({
  schema_version: z.literal(witnessVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  cost: z.string().max(132).regex(/^(?:0|-?[1-9][0-9]*)$/u),
  paths: z.tuple([pathSchema, pathSchema])
});
const report = fields => ({
  schema_version: "truth-harness.disjoint-dag-witness-report.v0",
  scope: "two-fixed-vertex-disjoint-routes-on-a-topologically-numbered-signed-DAG",
  proof_checker_backed: false,
  ...fields
});

export function replayDisjointDagWitness(queryRaw, witnessRaw) {
  const input = inspectDisjointDagQuery(queryRaw);
  if (input.error) return report({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const context = { query_sha256 };
  const reject = failure => report({ status: "rejected", ...context, failure });
  if (graph.failure) return reject(graph.failure);
  const witness = readDagReplayPacket(witnessRaw, witnessSchema);
  if (!witness) return report({ status: "invalid", ...context, error: "invalid_witness_shape" });
  context.witness_sha256 = createHash("sha256").update(witnessRaw).digest("hex");
  if (witness.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });

  const occupied = new Set();
  let cost = 0n;
  let arcs_checked = 0;
  for (const [label, path] of witness.paths.entries()) {
    if (path[0] !== query.sources[label] || path.at(-1) !== query.targets[label]) {
      return reject({ condition: "witness_terminals", label });
    }
    for (const [step, vertex] of path.entries()) {
      if (vertex >= query.vertex_count) return reject({ condition: "witness_vertex", label, step, vertex });
      if (occupied.has(vertex)) return reject({ condition: "witness_vertex_collision", label, step, vertex });
      occupied.add(vertex);
      if (step === 0) continue;
      const from = path[step - 1];
      const arc = graph.forward[from].find(([to]) => to === vertex);
      if (!arc) return reject({ condition: "witness_arc_missing", label, from, to: vertex });
      cost += arc[1];
      arcs_checked++;
    }
  }
  if (cost !== BigInt(witness.cost)) return reject({ condition: "witness_cost", actual_cost: String(cost) });
  return report({ status: "accepted", ...context, conclusion: "feasible-upper-bound",
    upper_bound: String(cost), arcs_checked });
}

function traceRemainingPaths(query, kept) {
  const next = new Map();
  for (const edge of kept) {
    const [from, to] = query.edges[edge];
    if (next.has(from)) return;
    next.set(from, to);
  }
  const paths = [];
  for (const [label, source] of query.sources.entries()) {
    const path = [source];
    while (path.at(-1) !== query.targets[label]) {
      const to = next.get(path.at(-1));
      if (to === undefined || to <= path.at(-1)) return;
      path.push(to);
    }
    paths.push(path);
  }
  return paths;
}

export function findDisjointDagWitness(queryRaw, spectrumRaw, {
  strategy = "grouped", maxProbes = 128, termBudget
} = {}) {
  if (!["grouped", "individual"].includes(strategy) || !Number.isInteger(maxProbes) ||
      maxProbes < 1 || maxProbes > maxProbeLimit) {
    return report({ status: "invalid", error: "invalid_search_options" });
  }
  if (typeof spectrumRaw !== "string") return report({ status: "invalid", error: "missing_spectrum_certificate" });

  const spectrum = replayDisjointDagSpectrum(queryRaw, spectrumRaw, { termBudget });
  if (spectrum.status === "limited") return report({
    status: "limited", query_sha256: spectrum.query_sha256, reason: "spectrum_replay_limited",
    spectrum_reason: spectrum.reason
  });
  if (spectrum.status !== "accepted" || spectrum.conclusion !== "optimal") return report({
    status: "rejected", query_sha256: spectrum.query_sha256,
    failure: { condition: "accepted_optimal_spectrum_required", spectrum_status: spectrum.status,
      spectrum_conclusion: spectrum.conclusion, spectrum_failure: spectrum.failure }
  });

  const { query } = inspectDisjointDagQuery(queryRaw);
  const { objective, optimal_count, query_sha256, certificate_sha256 } = spectrum;
  const context = { query_sha256, spectrum_certificate_sha256: certificate_sha256,
    lower_bound: objective, optimal_count };
  const work = { strategy, max_probes: maxProbes, probes: 0, removable_groups: 0,
    limited_probes: 0, coefficient_updates: 0 };
  const indices = query.edges.map((_, index) => index);
  let kept = indices;
  let stopped;

  function remove(group) {
    if (!group.length) return true;
    if (work.probes === maxProbes) {
      stopped = "probe_budget";
      return false;
    }

    const dropped = new Set(group);
    const remainder = kept.filter(edge => !dropped.has(edge));
    const candidate = JSON.stringify({ ...query, edges: remainder.map(edge => query.edges[edge]) });
    work.probes++;
    const checked = replayDisjointDagSpectrum(candidate, undefined, { atMost: objective, termBudget });
    work.coefficient_updates += checked.work?.coefficient_updates ?? 0;
    if (checked.status === "accepted" && checked.conclusion === "optimal") {
      if (checked.objective !== objective) throw new Error("inconsistent_subgraph_objective");
      kept = remainder;
      work.removable_groups++;
      return true;
    }
    if (checked.status === "limited") work.limited_probes++;
    else if (checked.conclusion !== "no-pair-at-or-below") throw new Error("invalid_subgraph_probe");
    if (group.length === 1) {
      if (checked.status === "accepted") return true;
      stopped = "coefficient_probe_budget";
      return false;
    }

    const middle = Math.floor(group.length / 2);
    return remove(group.slice(0, middle)) && remove(group.slice(middle));
  }

  const complete = strategy === "grouped" ? remove(indices) : indices.every(edge => remove([edge]));
  work.retained_edges = kept.length;
  if (!complete) return report({ status: "limited", ...context, reason: stopped, work });
  const paths = traceRemainingPaths(query, kept);
  if (!paths) return report({ status: "invalid", ...context, error: "missing_paths_in_reduced_graph", work });
  const witness = { schema_version: witnessVersion, query_sha256, cost: objective, paths };
  const verification = replayDisjointDagWitness(queryRaw, JSON.stringify(witness));
  if (verification.status !== "accepted") {
    return report({ status: "invalid", ...context, error: "internal_witness_rejected", work, verification });
  }
  return report({ status: "accepted", ...context, conclusion: "optimal", objective, witness, verification, work });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...args] = process.argv.slice(2);
  const options = {};
  const numeric = new Map([["--max-probes", "maxProbes"], ["--term-budget", "termBudget"]]);
  if (mode === "find") {
    while (args[0]?.startsWith("--")) {
      if (args[0] === "--individual" && options.strategy === undefined) {
        args.shift();
        options.strategy = "individual";
      } else if (numeric.has(args[0]) && options[numeric.get(args[0])] === undefined) {
        const name = numeric.get(args.shift());
        const value = args.shift() ?? "";
        options[name] = /^[1-9][0-9]*$/u.test(value) ? Number(value) : NaN;
      } else break;
    }
  }
  let result;
  if (!["find", "check"].includes(mode) || args.length !== 2 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error:
      "Usage: disjoint-dag-witness.mjs find [--individual] [--max-probes N] [--term-budget N] <query> <spectrum-certificate> | disjoint-dag-witness.mjs check <query> <witness>" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      const packet = await boundedInput(args[1]);
      result = mode === "find" ? findDisjointDagWitness(query, packet, options) : replayDisjointDagWitness(query, packet);
    } catch {
      result = report({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[result.status];
}
