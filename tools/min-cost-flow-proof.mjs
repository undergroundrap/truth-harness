import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const maxVertices = 100;
const maxArcs = 1000;
const maxBytes = 65536;
const integer = /^(?:0|-?[1-9]\d{0,31})$/u;
const hash = raw => createHash("sha256").update(raw).digest("hex");
const modelPath = new URL("../docs/examples/lean-min-cost-flow/Model.lean", import.meta.url);
const cutPath = new URL("../docs/examples/lean-min-cost-flow/Cut.lean", import.meta.url);
const arcChunkSize = 16;
const int = n => BigInt(n) < 0n ? `(${n})` : String(n);
const list = items => `[${items.join(", ")}]`;
const decision = (name, proposition) => "private theorem " + name + " : " + proposition + " := by decide +kernel";
const charge = (balances, potentials) => balances.reduce((sum, b, i) => sum + b * BigInt(potentials[i]), 0n);
const lowerContribution = (arc, potentials, cost) => {
  const reduced = cost + BigInt(potentials[arc.source]) - BigInt(potentials[arc.target]);
  return reduced * (reduced < 0n ? arc.upper : arc.lower);
};

export function parseBFlowProblem(raw) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > maxBytes || raw.charCodeAt(0) === 0xfeff) {
    throw new Error("Expected a bounded UTF-8 flow input without a byte-order mark");
  }
  const tokens = raw.trim().split(/\s+/u);
  if (!tokens.every(token => integer.test(token))) throw new Error("Expected canonical decimal integers");
  const [vertexCount, arcCount] = tokens.slice(0, 2).map(Number);
  if (!Number.isInteger(vertexCount) || vertexCount < 1 || vertexCount > maxVertices ||
      !Number.isInteger(arcCount) || arcCount < 0 || arcCount > maxArcs ||
      tokens.length !== 2 + vertexCount + 5 * arcCount) {
    throw new Error("Invalid flow input dimensions");
  }
  const vertices = Array.from({ length: vertexCount }, (_, v) => v);
  const balances = tokens.slice(2, 2 + vertexCount).map(BigInt);
  const arcs = Array.from({ length: arcCount }, (_, i) => {
    const offset = 2 + vertexCount + 5 * i;
    const [sourceToken, targetToken, lower, upper, cost] = tokens.slice(offset, offset + 5);
    const [source, target] = [Number(sourceToken), Number(targetToken)];
    if (source < 0 || source >= vertexCount || target < 0 || target >= vertexCount || BigInt(lower) > BigInt(upper)) {
      throw new Error("Invalid flow arc endpoints or bounds at index " + i);
    }
    return { source, target, lower: BigInt(lower), upper: BigInt(upper), cost: BigInt(cost) };
  });
  return { vertices, balances, arcs };
}

function readCertificate(raw, queryHash, { vertices, arcs }) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > maxBytes || raw.charCodeAt(0) === 0xfeff) {
    throw new Error("Expected a bounded UTF-8 certificate without a byte-order mark");
  }
  const certificate = parseUniqueJson(raw);
  if (!certificate || typeof certificate !== "object" || Array.isArray(certificate) || certificate.query_sha256 !== queryHash) {
    throw new Error("Invalid flow certificate or input digest");
  }
  if (Object.hasOwn(certificate, "cut")) {
    const { cut, direction } = certificate;
    if (Object.keys(certificate).length !== 3 || !["upper", "lower"].includes(direction) ||
        !Array.isArray(cut) || cut.length < 1 || cut.length > vertices.length ||
        cut.some(vertex => !Number.isInteger(vertex) || vertex < 0 || vertex >= vertices.length) ||
        new Set(cut).size !== cut.length) throw new Error("Invalid flow cut certificate");
    return certificate;
  }
  const valid = (values, size) => Array.isArray(values) && values.length === size &&
    values.every(value => typeof value === "string" && integer.test(value));
  const keys = ["query_sha256", "objective", "flows", "potentials"];
  if (Object.keys(certificate).length !== keys.length || keys.some(key => !Object.hasOwn(certificate, key)) ||
      typeof certificate.objective !== "string" || !integer.test(certificate.objective) ||
      !valid(certificate.flows, arcs.length) || !valid(certificate.potentials, vertices.length)) {
    throw new Error("Invalid flow certificate or input digest");
  }
  return certificate;
}

export function prepareBFlowProof(queryRaw, certificateRaw) {
  const query = parseBFlowProblem(queryRaw);
  const query_sha256 = hash(queryRaw);
  const certificate = readCertificate(certificateRaw, query_sha256, query);
  const { objective, flows, potentials, cut, direction } = certificate;
  const readModel = path => readFileSync(path, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const theorem = cut ? "library_checker_bflow_infeasible" : "library_checker_bflow_optimum";
  const model = readModel(modelPath) + (cut ? "\n\n" + readModel(cutPath) : "");
  const { declarations, statement, before, proof, cutGap } = cut
    ? chunkedCutProof(query, cut, direction, theorem)
    : chunkedProof({ ...query, optimum: objective, flows, potentials, theorem });
  const common = model + "\n\n" + declarations + "\n";
  const challenge_source = common + statement + "  sorry\n";
  const solution_source = common.replace("import Std\n", "import Std\n\nset_option Elab.async false\n") + before + "\n" + proof;
  return { status: "prepared", proof_checker_backed: false, theorem, query_sha256,
    ...(cut ? { claim: "infeasible", cut_gap: cutGap } : { objective }),
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source), challenge_source, solution_source };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
      throw new Error("Usage: min-cost-flow-proof.mjs <query.in|-> <certificate.json|->");
    }
    const [query, certificate] = await Promise.all(args.map(boundedInput));
    console.log(JSON.stringify(prepareBFlowProof(query, certificate)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

function chunkedGraph({ arcs, balances, vertices }) {
  const chunks = [];
  for (let i = 0; i < Math.max(1, arcs.length); i += arcChunkSize) chunks.push(arcs.slice(i, i + arcChunkSize));
  const names = chunks.map((_, i) => i);
  const declarations = [
    ...chunks.map((group, i) => "def edgeChunk" + i + " : List BFlowArc := " +
      list(group.map(({ source, target, lower, upper, cost }) => `⟨${[source, target, lower, upper, cost].map(int).join(", ")}⟩`))),
    "def publishedArcs : List BFlowArc := " + names.map(i => "edgeChunk" + i).join(" ++ "),
    "def publishedVertices : List Nat := " + list(vertices),
    "def publishedBalances : Array Int := #" + list(balances.map(int)),
    "def publishedBalance (vertex : Nat) : Int := publishedBalances[vertex]?.getD 0",
  ].join("\n") + "\n";
  return { declarations, chunks, names };
}

function chunkedProof({ arcs, balances, vertices, optimum, flows, potentials, theorem }) {
  const graph = chunkedGraph({ arcs, balances, vertices });
  const { chunks, names } = graph;
  const declarations = graph.declarations + "def publishedOptimum : Int := " + int(optimum) + "\n";
  const join = (items, prefix, fallback = "[]") => items.length ? items.map(i => prefix + i).join(" ++ ") : fallback;
  const statement = [
    "theorem " + theorem + " :",
    "    (∃ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow ∧ bflowCost flow = publishedOptimum) ∧",
    "      (∀ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow → publishedOptimum ≤ bflowCost flow) := by"
  ].join("\n") + "\n";
  const value = (chunk, f) => chunk.reduce((total, arc, i) => total + f(arc, i), 0n);
  const command = (prefix, suffix = []) => [...prefix, ...suffix].join(", ");
  const interval = "fun row => decide (row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper)";
  const netCheck = "fun v => decide (bflowNet winner v = publishedBalance v)";
  const before = [
    "set_option maxRecDepth 16384",
    "set_option maxHeartbeats 4000000",
    "private def prices : BFlowPrices := publishedVertices.zip " + list(potentials.map(int)),
    ...chunks.flatMap((group, i) => {
      const offset = i * arcChunkSize;
      return [
        "private def flowChunk" + i + " : BFlow := edgeChunk" + i + ".zip " + list(flows.slice(offset, offset + group.length).map(int)),
        decision("align" + i, "flowChunk" + i + ".map Prod.fst = edgeChunk" + i),
        decision("within" + i, "flowChunk" + i + ".all (" + interval + ") = true"),
        decision("cost" + i, "bflowCost (flowChunk" + i + ") = " + int(value(group, (a, j) => a.cost * BigInt(flows[offset + j])))),
        decision("floor" + i, "(edgeChunk" + i + ".map (bflowArcFloor prices)).sum = " +
          int(value(group, arc => lowerContribution(arc, potentials, arc.cost)))),
      ];
    }),
    "private def winner : BFlow := " + join(names, "flowChunk"),
    ...vertices.map(v => decision("net" + v, "decide (bflowNet winner " + v + " = publishedBalance " + v + ") = true")),
    decision("scope", "∀ row ∈ prices, row.1 ∈ publishedVertices"),
    decision("charge", "bflowCharge prices publishedBalance = " + int(charge(balances, potentials))),
    "private theorem packedFeasible : BFlowFeasible publishedArcs publishedVertices publishedBalance winner := by",
    "  refine ⟨?_, ?_, ?_⟩",
    "  · simp only [" + command(["winner", "publishedArcs", "List.map_append"], names.map(i => "align" + i)) + "]",
    "  · intro row member",
    "    have checked : winner.all (" + interval + ") = true := by",
    "      simp only [" + command(["winner", "List.all_append", "Bool.and_self"], names.map(i => "within" + i)) + "]",
    "    exact of_decide_eq_true (List.all_eq_true.mp checked row member)",
    "  · intro v member",
    "    have checked : publishedVertices.all (" + netCheck + ") = true := by",
    "      simp only [" + command(["publishedVertices", "List.all_cons", "List.all_nil", "Bool.and_self"], vertices.map(v => "net" + v)) + "]",
    "    exact of_decide_eq_true (List.all_eq_true.mp checked v member)",
    "private theorem winnerCost : bflowCost winner = publishedOptimum := by",
    "  simp only [winner, publishedOptimum, bflowCost, List.map_append, List.sum_append]",
    "  change " + join(names, "bflowCost flowChunk", "0").replaceAll(" ++ ", " + ") + " = _",
    "  rw [" + names.map(i => "cost" + i).join(", ") + "] <;> decide +kernel",
    "private theorem floorCost : bflowFloor publishedArcs publishedBalance prices = publishedOptimum := by",
    "  simp only [" + command(["bflowFloor", "publishedArcs", "publishedOptimum", "List.map_append", "List.sum_append", "charge"], names.map(i => "floor" + i)) + "]",
    "  decide +kernel",
  ].join("\n") + "\n";
  const proof = statement +
    "  exact bflow_certified_optimum publishedArcs publishedVertices publishedBalance prices scope winner\n" +
    "    packedFeasible publishedOptimum winnerCost floorCost\n";
  return { declarations, statement, before, proof };
}

function chunkedCutProof(query, cut, direction, theorem) {
  const { declarations, chunks, names } = chunkedGraph(query);
  const side = new Set(cut);
  const mark = direction === "upper" ? -1 : 1;
  const potentials = query.vertices.map(vertex => side.has(vertex) ? mark : 0);
  const floorChunks = chunks.map(group => group.reduce((sum, arc) => sum + lowerContribution(arc, potentials, 0n), 0n));
  const bill = charge(query.balances, potentials);
  const statement = "theorem " + theorem + " :\n" +
    "    ¬ ∃ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow := by\n";
  const before = [
    "set_option maxRecDepth 16384",
    "set_option maxHeartbeats 4000000",
    "private def prices : BFlowPrices := " + list(cut.map(vertex => "(" + vertex + ", " + int(mark) + ")")),
    decision("scope", "∀ row ∈ prices, row.1 ∈ publishedVertices"),
    decision("charge", "bflowCharge prices publishedBalance = " + int(bill)),
    ...names.map(i => decision("cutFloor" + i,
      "((edgeChunk" + i + ".map bflowFreeArc).map (bflowArcFloor prices)).sum = " + int(floorChunks[i]))),
    "private theorem deficit : 0 < bflowFloor (publishedArcs.map bflowFreeArc) publishedBalance prices := by",
    "  simp only [" + ["bflowFloor", "publishedArcs", "List.map_append", "List.sum_append", "charge",
      ...names.map(i => "cutFloor" + i)].join(", ") + "] <;> decide +kernel",
  ].join("\n") + "\n";
  const proof = statement + "  exact bflow_infeasible_from_floor publishedArcs publishedVertices publishedBalance prices scope deficit\n";
  const cutGap = String(floorChunks.reduce((sum, value) => sum + value, 0n) - bill);
  return { declarations, statement, before, proof, cutGap };
}
