import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const maxVertices = 1024;
const maxArcs = 4096;
const maxBytes = 65536;
const vertex = z.number().int().min(0).max(maxVertices - 1);
const natural = z.string().regex(/^(?:0|[1-9][0-9]{0,127})$/u);
const integer = z.string().regex(/^(?:0|-?[1-9][0-9]{0,127})$/u);
const terminals = z.array(vertex).min(1).max(64);
const querySchema = z.strictObject({
  schema_version: z.literal("truth-harness.capacitated-routing-query.v0"),
  vertex_count: z.number().int().min(1).max(maxVertices),
  arcs: z.array(z.tuple([vertex, vertex, natural, integer])).max(maxArcs),
  source_vertices: terminals,
  target_vertices: terminals,
  pairing: z.enum(["interchangeable", "fixed"]),
});
const certificateSchema = z.strictObject({
  schema_version: z.literal("truth-harness.capacitated-routing-certificate.v0"),
  query_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  flows: z.array(natural).max(maxArcs),
  potentials: z.array(integer).max(maxVertices),
});

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.capacitated-routing-report.v0",
  scope: "integral-single-commodity-routing-on-a-dag",
  proof_checker_backed: false,
  ...fields,
});

function read(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > maxBytes) return null;
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).some(key => !Object.hasOwn(schema.shape, key))) return null;
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function acyclic(arcs, outgoing) {
  const indegree = outgoing.map(() => 0);
  for (const [,to] of arcs) indegree[to]++;
  const ready = indegree.flatMap((degree, v) => degree === 0 ? [v] : []);
  for (let i = 0; i < ready.length; i++) {
    for (const arc of outgoing[ready[i]]) {
      const to = arcs[arc][1];
      if (--indegree[to] === 0) ready.push(to);
    }
  }
  return ready.length === outgoing.length;
}

function prepare(queryRaw) {
  const query = read(queryRaw, querySchema);
  if (!query) return { failure: report({ status: "invalid", error: "invalid_query" }) };
  const context = { query_sha256: sha(queryRaw) };
  const { vertex_count, arcs, source_vertices, target_vertices, pairing } = query;
  const axes = [...source_vertices, ...target_vertices];
  if (source_vertices.length !== target_vertices.length || new Set(axes).size !== axes.length
    || axes.some(v => v >= vertex_count) || arcs.some(([a,b]) => a >= vertex_count || b >= vertex_count)) {
    return { failure: report({ status: "invalid", ...context, error: "invalid_query_dimensions" }) };
  }
  if (pairing === "fixed") {
    return { failure: report({ status: "inapplicable", ...context, error: "fixed_pairs_require_source_identity" }) };
  }
  const outgoing = Array.from({ length: vertex_count }, () => []);
  for (const [index, [from]] of arcs.entries()) outgoing[from].push(index);
  if (!acyclic(arcs, outgoing)) {
    return { failure: report({ status: "inapplicable", ...context, error: "routing_graph_is_cyclic" }) };
  }
  const balances = Array(vertex_count).fill(0);
  for (const source of source_vertices) balances[source] = 1;
  for (const target of target_vertices) balances[target] = -1;
  const flow_problem = { vertex_count, arcs, balances };
  return { query, outgoing, flow_problem, context: { ...context, flow_problem_sha256: sha(JSON.stringify(flow_problem)) } };
}

export function planCapacitatedRouting(queryRaw) {
  const { failure, flow_problem, context } = prepare(queryRaw);
  return failure ?? report({ status: "ready", ...context, flow_problem });
}

function decompose(query, outgoing, remaining) {
  const { arcs, source_vertices, target_vertices } = query;
  const unsatisfied = new Set(target_vertices);
  return source_vertices.map(source => {
    const arc_indices = [];
    let target = source, cost = 0n;
    while (!unsatisfied.delete(target)) {
      const arc = outgoing[target].find(index => remaining[index] > 0n);
      if (arc === undefined) throw new Error("Conserved DAG flow failed path decomposition");
      remaining[arc]--;
      arc_indices.push(arc);
      target = arcs[arc][1];
      cost += BigInt(arcs[arc][3]);
    }
    return { source, target, arc_indices, cost: String(cost) };
  });
}

export function replayCapacitatedRouting(queryRaw, certificateRaw) {
  const { failure, query, outgoing, flow_problem, context } = prepare(queryRaw);
  if (failure) return failure;
  const certificate = read(certificateRaw, certificateSchema);
  if (!certificate) return report({ status: "invalid", ...context, error: "invalid_certificate" });
  const binding = { ...context, certificate_sha256: sha(certificateRaw) };
  const reject = failure => report({ status: "rejected", ...binding, failure });
  if (certificate.query_sha256 !== context.query_sha256) return reject({ condition: "query_digest_mismatch" });
  const { arcs, balances, vertex_count } = flow_problem;
  if (certificate.flows.length !== arcs.length || certificate.potentials.length !== vertex_count) {
    return report({ status: "invalid", ...binding, error: "certificate_dimensions" });
  }
  const flows = certificate.flows.map(BigInt), potentials = certificate.potentials.map(BigInt);
  const net = Array(vertex_count).fill(0n);
  let objective = 0n;
  for (const [arc_index, [from,to,capacityText,costText]] of arcs.entries()) {
    const flow = flows[arc_index], capacity = BigInt(capacityText);
    if (flow > capacity) return reject({ condition: "capacity", arc_index, flow: String(flow), capacity: capacityText });
    net[from] += flow;
    net[to] -= flow;
    objective += flow * BigInt(costText);
  }
  for (const [vertex, expected] of balances.entries()) {
    if (net[vertex] !== BigInt(expected)) {
      return reject({ condition: "conservation", vertex, net_outflow: String(net[vertex]), expected: String(expected) });
    }
  }
  let lower = balances.reduce((sum, balance, vertex) => sum - BigInt(balance) * potentials[vertex], 0n);
  for (const [arc_index, [from,to,capacityText,costText]] of arcs.entries()) {
    const flow = flows[arc_index], capacity = BigInt(capacityText);
    const reduced = BigInt(costText) + potentials[from] - potentials[to];
    if (reduced < 0n) {
      if (flow < capacity) return reject({ condition: "residual_cost", arc_index, direction: "forward", reduced_cost: String(reduced) });
      lower += capacity * reduced;
    }
    if (reduced > 0n && flow > 0n) {
      return reject({ condition: "residual_cost", arc_index, direction: "reverse", reduced_cost: String(-reduced) });
    }
  }
  const routes = decompose(query, outgoing, flows);
  return report({ status: "replayed", ...binding, objective: String(objective), lower_bound: String(lower), routes });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const [mode,...args] = process.argv.slice(2);
  let result;
  if (!((mode === "plan" && args.length === 1) || (mode === "replay" && args.length === 2))
    || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: capacitated-routing-handoff.mjs plan <query.json|-> OR replay <query.json|-> <certificate.json|->" });
  } else {
    let input;
    try {
      input = await Promise.all(args.map(boundedInput));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
    if (input) result = mode === "plan" ? planCapacitatedRouting(input[0]) : replayCapacitatedRouting(...input);
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = ["ready", "replayed"].includes(result.status) ? 0 : result.status === "invalid" ? 2 : 1;
}
