import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";
import { inspectWeightedPathCertificate } from "./weighted-path-certificate.mjs";

const maxBytes = 65536;
const maxPairs = 4096;
const maxEdges = 8192;
const state = z.number().int().min(0).max(maxPairs - 1);
const symbol = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/u);
const fee = z.string().max(128).regex(/^(?:0|[1-9][0-9]*)$/u);
const machine = z.strictObject({
  start: state, accepting: z.array(state).max(maxPairs),
  transitions: z.array(z.array(z.unknown()).max(128)).min(1).max(maxPairs),
});
const modelSchema = z.strictObject({
  schema_version: z.literal("truth-harness.automata-cost-instance.v0"),
  alphabet: z.array(z.string().max(64)).max(128),
  left: machine, right: machine,
  fees: z.array(z.unknown()).max(128),
  fee_overrides: z.array(z.tuple([state, state, z.string().max(64), z.unknown()])).max(maxEdges).optional(),
  claim: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("least_cost"), word: z.array(symbol).max(maxPairs), cost: fee }),
    z.strictObject({ kind: z.literal("no_distinguishing_word") }),
  ]),
});
const querySchema = modelSchema.omit({ claim: true }).extend({
  schema_version: z.literal("truth-harness.automata-cost-query.v0"),
});
const names = ["common_alphabet", "total_deterministic_transitions", "acceptance_xor",
  "nonnegative_exact_fees", "product_graph_binding", "weighted_distance_certificate", "claim"];
const sha = text => createHash("sha256").update(text).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.automata-cost-applicability-report.v0",
  scope: "supplied-finite-automata-model",
  proof_checker_backed: false,
  ...fields,
});

function ownsOnly(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every(key => keys.includes(key));
}

function ownsClaimFields(value) {
  return ownsOnly(value, ["kind", "word", "cost"])
    && (value.kind !== "no_distinguishing_word" || Object.keys(value).length === 1);
}

export function isAutomataCostClaim(value) {
  return ownsClaimFields(value)
    && (value.kind === "no_distinguishing_word" ||
      (value.kind === "least_cost" && Array.isArray(value.word) && value.word.length <= maxPairs
        && value.word.every(item => typeof item === "string") && typeof value.cost === "string"))
    && modelSchema.shape.claim.safeParse(value).success;
}

function readModel(raw, schema) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > maxBytes) return null;
  try {
    const input = parseUniqueJson(raw, { naturalNumbersOnly: true });
    // Check own fields before schema parsing, including keys such as __proto__.
    if (!ownsOnly(input, Object.keys(schema.shape))
      || ![input.left, input.right].every(side => ownsOnly(side, Object.keys(machine.shape)))
      || (schema === modelSchema && !ownsClaimFields(input.claim))) return null;
    const parsed = schema.safeParse(input);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function checkAutomataCostApplicability(modelRaw, certificateRaw) {
  const model = readModel(modelRaw, modelSchema);
  if (!model) return report({ status: "invalid", error: "invalid_model" });
  return analyzeModel(model, modelRaw, certificateRaw, false);
}

export function inspectAutomataCostQuery(queryRaw) {
  const query = readModel(queryRaw, querySchema);
  if (!query) return report({ status: "invalid", error: "invalid_query" });
  return analyzeModel(query, queryRaw, undefined, true);
}

function analyzeModel(model, modelRaw, certificateRaw, planOnly) {
  const checks = Object.fromEntries(names.map(name => [name, { status: "not_checked" }]));
  const hashes = { model_sha256: sha(modelRaw) };
  const finish = (status, fields = {}) => report({ status, ...hashes, checks, ...fields });
  const pass = (name, details) => { checks[name] = { status: "pass", ...details }; };
  const fail = (status, name, reason, details = {}) => {
    checks[name] = { status: "fail", reason, ...details };
    return finish(status);
  };

  const { alphabet, left, right, fees, fee_overrides = [], claim } = model;
  const symbolIndex = new Map(alphabet.map((s, i) => [s, i]));
  if (alphabet.some(s => !symbol.safeParse(s).success) || symbolIndex.size !== alphabet.length) {
    return fail("declined", "common_alphabet", "expected_distinct_nonempty_symbol_ids");
  }
  pass("common_alphabet", { symbol_count: alphabet.length });

  let invalidTarget;
  for (const [side, { start, transitions }] of Object.entries({ left, right })) {
    if (start >= transitions.length) {
      return fail("declined", "total_deterministic_transitions", "start_outside_machine", { side });
    }
    for (const [row, targets] of transitions.entries()) {
      if (targets.length !== alphabet.length) {
        return fail("declined", "total_deterministic_transitions", "symbol_count_mismatch", { side, row });
      }
      for (const [column, target] of targets.entries()) {
        if (Array.isArray(target) && target.length > 1) {
          return fail("declined", "total_deterministic_transitions", "multiple_successors", { side, row, column });
        }
        if (!state.safeParse(target).success || target >= transitions.length) {
          invalidTarget ??= { side, row, column };
        }
      }
    }
  }
  if (invalidTarget) {
    return fail("declined", "total_deterministic_transitions", "expected_one_in_range_state", invalidTarget);
  }
  pass("total_deterministic_transitions", { left_states: left.transitions.length,
    right_states: right.transitions.length, symbols_per_step: 1 });

  if (left.accepting.some(q => q >= left.transitions.length) || right.accepting.some(q => q >= right.transitions.length)) {
    return fail("declined", "acceptance_xor", "accepting_state_outside_machine");
  }
  const leftAccepts = new Set(left.accepting), rightAccepts = new Set(right.accepting);
  const differs = (l, r) => leftAccepts.has(l) !== rightAccepts.has(r);
  pass("acceptance_xor", { semantics: "exactly_one_accepts_at_word_end" });

  if (fees.length !== alphabet.length || fees.some(value => !fee.safeParse(value).success)) {
    return fail("declined", "nonnegative_exact_fees", "expected_one_canonical_natural_fee_per_symbol");
  }
  const width = right.transitions.length;
  const vertex = (l, r) => l * width + r;
  const key = (l, r, a) => vertex(l, r) * alphabet.length + a;
  const overrides = new Map();
  for (const [i, [l, r, s, price]] of fee_overrides.entries()) {
    const a = symbolIndex.get(s);
    if (l >= left.transitions.length || r >= width || a === undefined || !fee.safeParse(price).success) {
      return fail("declined", "nonnegative_exact_fees", "invalid_fee_override", { index: i });
    }
    const id = key(l, r, a);
    if (overrides.has(id)) return fail("declined", "nonnegative_exact_fees", "duplicate_fee_override", { index: i });
    overrides.set(id, price);
  }
  const stepFee = (l, r, a) => overrides.get(key(l, r, a)) ?? fees[a];
  pass("nonnegative_exact_fees", { charged_at: "before_transition", override_count: overrides.size });

  const pairs = left.transitions.length * width;
  const edges = pairs * alphabet.length;
  const source = vertex(left.start, right.start);
  if (pairs > maxPairs || edges > maxEdges) return fail("declined", "product_graph_binding", "product_exceeds_limits");
  function* productEdges() {
    for (const [l, leftRow] of left.transitions.entries()) {
      for (const [r, rightRow] of right.transitions.entries()) {
        for (const [a, p] of leftRow.entries()) yield [vertex(l, r), vertex(p, rightRow[a]), stepFee(l, r, a)];
      }
    }
  }
  if (planOnly) {
    const mismatch_vertices = [];
    for (let v = 0; v < pairs; v++) {
      if (differs(Math.floor(v / width), v % width)) mismatch_vertices.push(v);
    }
    return { model, graph: { vertex_count: pairs, source, edges: [...productEdges()] }, mismatch_vertices, checks };
  }
  if (certificateRaw === undefined) return finish("incomplete", { needed: "weighted_path_certificate" });

  let certificate;
  try { certificate = inspectWeightedPathCertificate(certificateRaw); }
  catch { return fail("invalid", "product_graph_binding", "invalid_weighted_certificate"); }
  const { request, report: weighted } = certificate;
  hashes.certificate_sha256 = weighted.request_sha256;
  if (request.vertex_count !== pairs || request.source !== source || request.edges.length !== edges) {
    return fail("rejected", "product_graph_binding", "graph_dimensions_or_source_mismatch");
  }
  let index = 0;
  for (const [expectedFrom, expectedTo, expectedCost] of productEdges()) {
    const [from, to, cost] = request.edges[index];
    if (from !== expectedFrom || to !== expectedTo || cost !== expectedCost) {
      return fail("rejected", "product_graph_binding", "product_edge_mismatch", { edge_index: index });
    }
    index++;
  }
  pass("product_graph_binding", { vertex_count: pairs, edge_count: edges, source });
  if (weighted.status !== "accepted") {
    return fail("rejected", "weighted_distance_certificate", weighted.failure.condition, { weighted_failure: weighted.failure });
  }
  pass("weighted_distance_certificate", { labeled_count: weighted.labeled_count });

  let minimum = null;
  for (const [v, label] of request.labels.entries()) {
    if (label !== null && differs(Math.floor(v / width), v % width)) {
      const d = BigInt(label.distance);
      if (minimum === null || d < minimum) minimum = d;
    }
  }
  if (claim.kind === "no_distinguishing_word") {
    if (minimum !== null) return fail("rejected", "claim", "reachable_mismatch", { minimum_cost: String(minimum) });
    pass("claim", { kind: claim.kind });
    return finish("accepted", { theorem: "no_distinguishing_word_of_unreachable_mismatches" });
  }

  let l = left.start, r = right.start, total = 0n;
  for (const [i, s] of claim.word.entries()) {
    const a = symbolIndex.get(s);
    if (a === undefined) return fail("rejected", "claim", "unknown_symbol_in_word", { word_index: i });
    total += BigInt(stepFee(l, r, a));
    [l, r] = [left.transitions[l][a], right.transitions[r][a]];
  }
  if (!differs(l, r)) return fail("rejected", "claim", "word_does_not_distinguish");
  if (total !== BigInt(claim.cost)) return fail("rejected", "claim", "word_cost_mismatch", { actual_cost: String(total) });
  if (total !== minimum) {
    return fail("rejected", "claim", "word_not_minimal", { minimum_cost: minimum === null ? null : String(minimum) });
  }
  pass("claim", { kind: claim.kind, minimum_cost: String(total), terminal_pair: [l, r], word_length: claim.word.length });
  return finish("accepted", { theorem: "least_cost_distinguishing_word" });
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length < 1 || args.length > 2 || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    result = report({ status: "invalid", error: "Usage: automata-cost-applicability.mjs <model.json|-> [<certificate.json|->]" });
  } else {
    try {
      const modelRaw = await boundedInput(args[0]);
      const certificateRaw = args[1] === undefined ? undefined : await boundedInput(args[1]);
      result = checkAutomataCostApplicability(modelRaw, certificateRaw);
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "invalid" ? 2 : 1;
}
