import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const limit = 64;
const index = z.number().int().min(0).max(limit - 1);
const integer = z.string().regex(/^(?:0|-?[1-9][0-9]{0,127})$/u);
const problemSchema = z.strictObject({
  schema_version: z.literal("truth-harness.assignment-problem.v0"),
  size: z.number().int().min(1).max(limit),
  edges: z.array(z.tuple([index, index, integer])).max(limit * limit),
});
const additionCost = z.string().regex(/^(?:0|[1-9][0-9]{0,127})$/u);
const weightedProblemSchema = z.strictObject({
  schema_version: z.literal("truth-harness.assignment-weighted-repair-problem.v0"),
  size: z.number().int().min(1).max(limit),
  existing_edges: z.array(z.tuple([index, index])).max(limit * limit),
  allowed_additions: z.array(z.tuple([index, index, additionCost])).max(limit * limit),
});
const certificateSchema = z.strictObject({
  schema_version: z.literal("truth-harness.assignment-certificate.v0"),
  columns: z.array(index).max(limit),
  row_potentials: z.array(integer).max(limit),
  column_potentials: z.array(integer).max(limit),
});
const hallSchema = z.strictObject({
  schema_version: z.literal("truth-harness.assignment-infeasibility-certificate.v0"),
  rows: z.array(index).min(1).max(limit),
});
const repairSchema = z.strictObject({
  schema_version: z.literal("truth-harness.assignment-repair-certificate.v0"),
  columns: z.array(index).max(limit),
  rows: z.array(index).max(limit),
});
// An integer dual may need magnitudes up to size times the largest price.
const weightedPotential = z.string().regex(/^(?:0|-?[1-9][0-9]{0,129})$/u);
const weightedCertificateSchema = certificateSchema.extend({
  schema_version: z.literal("truth-harness.assignment-weighted-repair-certificate.v0"),
  row_potentials: z.array(weightedPotential).max(limit),
  column_potentials: z.array(weightedPotential).max(limit),
});
const restrictedHallSchema = hallSchema.extend({
  schema_version: z.literal("truth-harness.assignment-restricted-repair-infeasibility-certificate.v0"),
});
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const report = fields => ({
  schema_version: "truth-harness.assignment-certificate-report.v0",
  scope: "supplied-square-assignment-with-signed-integer-costs",
  proof_checker_backed: false,
  ...fields,
});
const invalidDimensions = ({ scope }) => report({
  ...(scope ? { scope } : {}), status: "invalid", input: "certificate", error: "certificate_dimensions",
});

function read(raw, ...schemas) {
  if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > 65536) return null;
  try {
    const value = parseUniqueJson(raw, { naturalNumbersOnly: true });
    // Reject all extra fields before schema parsing, including prototype-like JSON keys.
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const schema = schemas.find(s => s.shape.schema_version.safeParse(value.schema_version).success);
    if (!schema
      || Object.keys(value).some(key => !Object.hasOwn(schema.shape, key))) return null;
    const result = schema.safeParse(value);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function deriveHallWitness({ size, edges }, rows, context) {
  if (rows.length > size || rows.some(row => row >= size)) {
    return { rejection: invalidDimensions(context) };
  }
  const selected = new Set();
  for (const row of rows) {
    if (selected.has(row)) {
      return { rejection: report({ status: "rejected", ...context,
        failure: { condition: "hall_rows_not_distinct", row } }) };
    }
    selected.add(row);
  }
  const neighbors = new Set();
  for (const [row, column] of edges) {
    if (selected.has(row)) neighbors.add(column);
  }
  const ascending = set => [...set].sort((a, b) => a - b);
  return { witness: { rows: ascending(selected), neighbor_columns: ascending(neighbors),
    deficiency: selected.size - neighbors.size } };
}

function checkHallWitness(witness, context) {
  const { deficiency } = witness;
  if (deficiency <= 0) {
    return report({ status: "rejected", ...context, failure: {
      condition: "hall_not_deficient", row_count: witness.rows.length,
      neighbor_count: witness.neighbor_columns.length,
    } });
  }
  return report({ status: "accepted", ...context, conclusion: "infeasible", witness });
}

function checkMinimumRepair(columns, costs, witness, context) {
  const size = costs.length;
  if (columns.length !== size || columns.some(column => column >= size)) {
    return invalidDimensions(context);
  }
  const used = new Set(), addedEdges = [];
  for (const [row, column] of columns.entries()) {
    if (used.has(column)) {
      return report({ status: "rejected", ...context,
        failure: { condition: "assignment_not_bijective", row, column } });
    }
    used.add(column);
    if (costs[row][column] === undefined) addedEdges.push([row, column]);
  }

  // Each selected row beyond the original neighborhood needs a new link.
  const lowerBound = Math.max(0, witness.deficiency);
  if (addedEdges.length !== lowerBound) {
    return report({ status: "rejected", ...context, failure: {
      condition: "repair_bound_not_tight", added_edge_count: addedEdges.length,
      lower_bound_added_edges: lowerBound,
    } });
  }
  return report({ status: "accepted", ...context, conclusion: "minimum_repair",
    minimum_added_edges: addedEdges.length, lower_bound_added_edges: lowerBound,
    columns, added_edges: addedEdges, witness });
}

function checkOptimalAssignment(edges, costs, certificate, context) {
  const size = costs.length;
  const { columns, row_potentials, column_potentials } = certificate;
  if ([columns, row_potentials, column_potentials].some(values => values.length !== size)
    || columns.some(column => column >= size)) {
    return invalidDimensions(context);
  }

  const reject = failure => report({ status: "rejected", ...context, failure });
  const seen = new Set();
  let objective = 0n;
  for (const [row, column] of columns.entries()) {
    if (seen.has(column)) return reject({ condition: "assignment_not_bijective", row, column });
    seen.add(column);
    const price = costs[row][column];
    if (price === undefined) return reject({ condition: "forbidden_pair", row, column });
    objective += price;
  }

  const u = row_potentials.map(BigInt), v = column_potentials.map(BigInt);
  for (const [row, column] of edges) {
    const bound = u[row] + v[column], price = costs[row][column];
    if (bound > price) return reject({ condition: "dual_constraint", row, column,
      bound: String(bound), cost: String(price) });
  }

  for (const [row, column] of columns.entries()) {
    const bound = u[row] + v[column], price = costs[row][column];
    if (bound !== price) return reject({ condition: "selected_edge_not_tight", row, column,
      bound: String(bound), cost: String(price) });
  }

  const lower = [...u, ...v].reduce((sum, price) => sum + price, 0n);
  return report({ status: "accepted", ...context, objective: String(objective), lower_bound: String(lower) });
}

export function checkAssignmentCertificate(problemRaw, certificateRaw) {
  const problem = read(problemRaw, problemSchema, weightedProblemSchema);
  if (!problem) return report({ status: "invalid", input: "problem", error: "invalid_problem_shape" });
  const { size } = problem;
  const weighted = Object.hasOwn(problem, "allowed_additions");
  const edges = weighted
    ? [...problem.existing_edges.map(([row, column]) => [row, column, "0"]), ...problem.allowed_additions]
    : problem.edges;
  const scope = weighted ? { scope: "supplied-square-assignment-with-restricted-nonnegative-addition-costs" } : {};
  const costs = Array.from({ length: size }, () => Array(size));
  for (const [edge_index, [row, column, price]] of edges.entries()) {
    if (row >= size || column >= size) {
      return report({ ...scope, status: "invalid", input: "problem", error: "edge_out_of_range", edge_index });
    }
    if (costs[row][column] !== undefined) {
      return report({ ...scope, status: "invalid", input: "problem", error: "duplicate_edge", edge_index });
    }
    costs[row][column] = BigInt(price);
  }

  const certificate = weighted
    ? read(certificateRaw, weightedCertificateSchema, restrictedHallSchema)
    : read(certificateRaw, certificateSchema, hallSchema, repairSchema);
  if (!certificate) {
    return report({ ...scope, status: "invalid", input: "certificate", error: "invalid_certificate_shape" });
  }
  const context = { ...scope, problem_sha256: hash(problemRaw), certificate_sha256: hash(certificateRaw),
    size, edge_count: edges.length };
  if (Object.hasOwn(certificate, "rows")) {
    const { rejection, witness } = deriveHallWitness({ size, edges }, certificate.rows, context);
    if (rejection) return rejection;
    if (Object.hasOwn(certificate, "columns")) return checkMinimumRepair(certificate.columns, costs, witness, context);
    const verdict = checkHallWitness(witness, context);
    return weighted && verdict.status === "accepted" ? { ...verdict, conclusion: "no_permitted_repair" } : verdict;
  }

  const verdict = checkOptimalAssignment(edges, costs, certificate, context);
  if (!weighted || verdict.status !== "accepted") return verdict;
  const additions = new Map(problem.allowed_additions.map(([i, j, price]) => [i * size + j, price]));
  const { columns } = certificate;
  const added_edges = columns.flatMap((j, i) => {
    const price = additions.get(i * size + j);
    return price === undefined ? [] : [[i, j, price]];
  });
  return { ...verdict, conclusion: "minimum_cost_repair", columns, added_edges };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  if (args.length !== 2 || args.some(arg => arg.startsWith("--")) || args.every(arg => arg === "-")) {
    result = report({ status: "invalid", error: "Usage: assignment-certificate.mjs <problem.json|-> <certificate.json|->" });
  } else {
    try {
      result = checkAssignmentCertificate(await boundedInput(args[0]), await boundedInput(args[1]));
    } catch {
      result = report({ status: "invalid", error: "input_read_failed" });
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "accepted" ? 0 : result.status === "rejected" ? 1 : 2;
}
