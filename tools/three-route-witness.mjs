import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { dagCostCeilingSchema, dagVertexIndex, dagVertexLimit, readDagReplayPacket } from "./disjoint-dag-cost-spectrum.mjs";
import { inspectThreeRouteQuery, replayThreeRouteSpectrum } from "./three-route-spectrum.mjs";

const witnessVersion = "truth-harness.three-route-witness.v0";
const labels = [0, 1, 2];
const maxProbeLimit = 1024;
const pathSchema = z.array(dagVertexIndex).min(1).max(dagVertexLimit);
export const threeRoutePathsSchema = z.tuple([pathSchema, pathSchema, pathSchema]);
const witnessSchema = z.strictObject({
  schema_version: z.literal(witnessVersion),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  cost: dagCostCeilingSchema,
  paths: threeRoutePathsSchema
});
const describe = fields => ({
  schema_version: "truth-harness.three-route-witness-report.v0",
  scope: "three-fixed-commodity-pairs-on-a-topologically-numbered-signed-DAG",
  proof_checker_backed: false,
  ...fields
});

export function evaluateThreeRoutePaths(query, graph, paths, { allowIntersections = false } = {}) {
  const reject = failure => ({ failure });
  const occupied = new Set();
  let total = 0n, arcs_checked = 0;
  for (const [label, path] of paths.entries()) {
    if (path[0] !== query.sources[label] || path.at(-1) !== query.targets[label]) {
      return reject({ condition: "witness_terminals", label });
    }
    for (const [step, vertex] of path.entries()) {
      if (vertex >= query.vertex_count) return reject({ condition: "witness_vertex", label, step, vertex });
      if (!allowIntersections) {
        if (occupied.has(vertex)) return reject({ condition: "witness_vertex_collision", label, step, vertex });
        occupied.add(vertex);
      }
      if (step === 0) continue;
      const from = path[step - 1];
      const arc = graph.forward[from].find(([to]) => to === vertex);
      if (!arc) return reject({ condition: "witness_arc_missing", label, from, to: vertex });
      if (!(arc[2] & (1 << label))) return reject({ condition: "witness_commodity_mask", label, from, to: vertex });
      total += arc[1];
      arcs_checked++;
    }
  }
  return { cost: total, arcs_checked };
}

export function replayThreeRouteWitness(queryRaw, witnessRaw) {
  const input = inspectThreeRouteQuery(queryRaw);
  if (input.error) return describe({ status: "invalid", error: input.error });
  const { query, query_sha256, graph } = input;
  const context = { query_sha256 };
  const reject = failure => describe({ status: "rejected", ...context, failure });
  if (graph.failure) return reject(graph.failure);
  const witness = readDagReplayPacket(witnessRaw, witnessSchema);
  if (!witness) return describe({ status: "invalid", ...context, error: "invalid_witness_shape" });
  context.witness_sha256 = createHash("sha256").update(witnessRaw).digest("hex");
  if (witness.query_sha256 !== query_sha256) return reject({ condition: "query_digest_mismatch" });
  const { failure, cost, arcs_checked } = evaluateThreeRoutePaths(query, graph, witness.paths);
  if (failure) return reject(failure);
  if (cost !== BigInt(witness.cost)) return reject({ condition: "witness_cost", actual_cost: String(cost) });
  return describe({ status: "accepted", ...context, conclusion: "feasible-upper-bound",
    upper_bound: String(cost), arcs_checked });
}

function tracePaths(query, masks) {
  const paths = [];
  for (const [label, source] of query.sources.entries()) {
    const target = query.targets[label];
    const next = Array.from({ length: query.vertex_count }, () => []);
    for (const [edge, [from, to]] of query.edges.entries()) {
      if (masks[edge] & (1 << label) && source <= from && to <= target) next[from].push(to);
    }
    const path = [source];
    while (path.at(-1) !== target) {
      const outgoing = next[path.at(-1)];
      if (outgoing.length !== 1) return;
      path.push(outgoing[0]);
    }
    paths.push(path);
  }
  return paths;
}

function* balancedCuts(low, high) {
  if (low > high) return;
  const mid = Math.floor((low + high) / 2);
  yield mid;
  yield* balancedCuts(low, mid - 1);
  yield* balancedCuts(mid + 1, high);
}

export function findThreeRouteWitness(queryRaw, spectrumRaw, { strategy = "cut", maxProbes = 128, termBudget } = {}) {
  if (!(strategy === "cut" || strategy === "grouped") || !Number.isInteger(maxProbes) ||
      maxProbes < 1 || maxProbes > maxProbeLimit) {
    return describe({ status: "invalid", error: "invalid_search_options" });
  }
  if (typeof spectrumRaw !== "string") return describe({ status: "invalid", error: "missing_spectrum_certificate" });
  const spectrum = replayThreeRouteSpectrum(queryRaw, spectrumRaw, { potential: "suffix", termBudget });
  if (spectrum.status === "limited") return describe({
    status: "limited", query_sha256: spectrum.query_sha256, reason: "spectrum_replay_limited",
    spectrum_reason: spectrum.reason
  });
  if (spectrum.status !== "accepted" || spectrum.conclusion !== "optimal") {
    return describe({ status: "rejected", query_sha256: spectrum.query_sha256,
      failure: { condition: "accepted_optimal_spectrum_required", spectrum_status: spectrum.status,
        spectrum_conclusion: spectrum.conclusion, spectrum_failure: spectrum.failure } });
  }

  const { query } = inspectThreeRouteQuery(queryRaw);
  const { objective, optimal_count, query_sha256, certificate_sha256 } = spectrum;
  const claim = { query_sha256, spectrum_certificate_sha256: certificate_sha256, lower_bound: objective, optimal_count };
  let kept = query.edges.map(([,,, mask]) => mask);
  const choices = query.edges.flatMap((_, edge) => labels.filter(label => kept[edge] & (1 << label))
    .map(label => ({ edge, label })));
  const work = { strategy, max_probes: maxProbes, probes: 0, limited_probes: 0,
    coefficient_updates: 0, split_inferences: 0, cut_arc_candidates_checked: 0 };

  function without(group) {
    const masks = [...kept];
    for (const { edge, label } of group) masks[edge] &= ~(1 << label);
    return masks;
  }

  function probeDrop(group) {
    if (work.probes === maxProbes) return "probe_budget";
    const masks = without(group);
    const edges = query.edges.flatMap(([from, to, cost], edge) => masks[edge] ? [[from, to, cost, masks[edge]]] : []);
    const request = JSON.stringify({ ...query, edges });
    work.probes++;
    const result = replayThreeRouteSpectrum(request, undefined, { atMost: objective, potential: "suffix", termBudget });
    work.coefficient_updates += result.work?.coefficient_updates ?? 0;
    if (result.status === "limited") {
      work.limited_probes++;
      return "coefficient_probe_budget";
    }
    if (result.status !== "accepted") throw new Error("invalid_subgraph_probe");
    if (result.conclusion === "no-triple-at-or-below") return "empty";
    if (result.conclusion !== "optimal" || result.objective !== objective) throw new Error("inconsistent_subgraph_objective");
    kept = masks;
    return "feasible";
  }

  function deleteGroups(group) {
    if (group.length === 0) return;
    const checked = probeDrop(group);
    if (checked === "feasible") return;
    if (checked === "probe_budget") return checked;
    if (group.length === 1) return checked === "empty" ? undefined : checked;
    const mid = Math.floor(group.length / 2);
    return deleteGroups(group.slice(0, mid)) ?? deleteGroups(group.slice(mid));
  }

  function chooseAcross(label, cut) {
    let crossing = choices.filter(choice => {
      if (choice.label !== label || !(kept[choice.edge] & (1 << label))) return false;
      work.cut_arc_candidates_checked++;
      const [from, to] = query.edges[choice.edge];
      return query.sources[label] <= from && from <= cut && cut < to && to <= query.targets[label];
    });
    if (crossing.length === 0) throw new Error("missing_cut_crossing");
    while (crossing.length > 1) {
      const mid = Math.floor(crossing.length / 2);
      const left = crossing.slice(0, mid), right = crossing.slice(mid);
      const testLeft = probeDrop(right);
      if (testLeft === "probe_budget") return testLeft;
      if (testLeft === "feasible") crossing = left;
      else if (testLeft === "empty") {
        kept = without(left);
        work.split_inferences++;
        crossing = right;
      } else {
        const testRight = probeDrop(left);
        if (testRight === "feasible") crossing = right;
        else if (testRight === "empty") {
          kept = without(right);
          work.split_inferences++;
          crossing = left;
        } else return testRight;
      }
    }
  }

  function solveCuts() {
    for (const cut of balancedCuts(0, query.vertex_count - 2)) {
      for (const label of labels) {
        if (!(query.sources[label] <= cut && cut < query.targets[label])) continue;
        const stopped = chooseAcross(label, cut);
        if (stopped) return stopped;
      }
    }
  }

  const stopped = strategy === "cut" ? solveCuts() : deleteGroups(choices);
  work.retained_label_arcs = choices.filter(({ edge, label }) => kept[edge] & (1 << label)).length;
  if (stopped) return describe({ status: "limited", ...claim, reason: stopped, work });
  const paths = tracePaths(query, kept);
  if (!paths) return describe({ status: "invalid", ...claim, error: "missing_paths_in_reduced_graph", work });
  const witness = { schema_version: witnessVersion, query_sha256, cost: objective, paths };
  const verification = replayThreeRouteWitness(queryRaw, JSON.stringify(witness));
  if (verification.status !== "accepted") {
    return describe({ status: "invalid", ...claim, error: "internal_witness_rejected", work, verification });
  }
  return describe({ status: "accepted", ...claim, conclusion: "optimal", objective, witness, verification, work });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode, ...args] = process.argv.slice(2);
  const options = {};
  const numeric = new Map([["--max-probes", "maxProbes"], ["--term-budget", "termBudget"]]);
  if (mode === "find") {
    while (args[0]?.startsWith("--")) {
      if (args[0] === "--grouped" && options.strategy === undefined) {
        args.shift();
        options.strategy = "grouped";
      } else if (numeric.has(args[0]) && options[numeric.get(args[0])] === undefined) {
        const name = numeric.get(args.shift());
        const value = args.shift() ?? "";
        options[name] = /^[1-9][0-9]*$/u.test(value) ? Number(value) : NaN;
      } else break;
    }
  }
  let output;
  if (!["find", "check"].includes(mode) || args.length !== 2 || args.some(arg => !arg || arg.startsWith("--")) ||
      args.filter(arg => arg === "-").length > 1) {
    output = describe({ status: "invalid", error:
      "Usage: three-route-witness.mjs find [--grouped] [--max-probes N] [--term-budget N] <query> <spectrum-certificate> | three-route-witness.mjs check <query> <witness>" });
  } else {
    try {
      const query = await boundedInput(args[0]);
      const packet = await boundedInput(args[1]);
      output = mode === "find" ? findThreeRouteWitness(query, packet, options) : replayThreeRouteWitness(query, packet);
    } catch {
      output = describe({ status: "invalid", error: "input_or_replay_failed" });
    }
  }
  console.log(JSON.stringify(output, null, 2));
  process.exitCode = { accepted: 0, rejected: 1, invalid: 2, limited: 3 }[output.status];
}
