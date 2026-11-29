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
const wirePath = new URL("../docs/examples/lean-min-cost-flow/Wire.lean", import.meta.url);
const balancePath = new URL("../docs/examples/lean-min-cost-flow/Balance.lean", import.meta.url);
const lookupPath = new URL("../docs/examples/lean-min-cost-flow/Lookup.lean", import.meta.url);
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

export function prepareBFlowProof(queryRaw, certificateRaw, {
  bindInput = false, sparseBalances = false, checkedPriceCache = sparseBalances
} = {}) {
  const query = parseBFlowProblem(queryRaw);
  const query_sha256 = hash(queryRaw);
  const certificate = readCertificate(certificateRaw, query_sha256, query);
  const { objective, flows, potentials, cut, direction } = certificate;
  const readModel = path => readFileSync(path, "utf8").replace(/\r\n/gu, "\n").trimEnd();
  const theorem = cut ? "library_checker_bflow_infeasible" : "library_checker_bflow_optimum";
  if (cut && sparseBalances) throw new Error("Sparse balances apply to an attaining flow certificate");
  if (checkedPriceCache && !sparseBalances) throw new Error("Checked price caching requires sparse balances");
  const model = readModel(modelPath) + (cut ? "\n\n" + readModel(cutPath) : "") +
    (sparseBalances ? "\n\n" + readModel(balancePath) : "") + (checkedPriceCache ? "\n\n" + readModel(lookupPath) : "");
  const { declarations, statement, before, proof, cutGap, claim } = cut
    ? chunkedCutProof(query, cut, direction, theorem)
    : chunkedProof({ ...query, optimum: objective, flows, potentials, theorem, sparseBalances, checkedPriceCache });
  const common = model + "\n\n" + declarations + "\n";
  let challenge_source = common + statement + "  sorry\n";
  let solution_source = common.replace("import Std\n", "import Std\n\nset_option Elab.async false\n") + before + "\n" + proof;
  let exportedTheorem = theorem;
  if (bindInput) {
    const bound = wireProof(queryRaw, query, claim, theorem);
    const rawModel = "\n" + readModel(wirePath) + "\n\n" + bound.declarations + "\n";
    challenge_source = common + rawModel + bound.statement + "  sorry\n";
    solution_source += rawModel + bound.checks + "\n" + bound.statement + bound.proof;
    exportedTheorem = bound.theorem;
  }
  return { status: "prepared", proof_checker_backed: false, theorem: exportedTheorem, query_sha256,
    ...(cut ? { claim: "infeasible", cut_gap: cutGap } : { objective }),
    ...(bindInput ? { canonical_input_bound: true } : {}),
    ...(sparseBalances ? { balance_check: "checked-arc-updates" } : {}),
    ...(checkedPriceCache ? { checked_price_cache: true } : {}),
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source), challenge_source, solution_source };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  try {
    const args = process.argv.slice(2);
    const bindInput = args.includes("--bind-input");
    const sparseBalances = args.includes("--sparse-balances");
    if (bindInput) args.splice(args.indexOf("--bind-input"), 1);
    if (sparseBalances) args.splice(args.indexOf("--sparse-balances"), 1);
    if (args.length !== 2 || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
      throw new Error("Usage: min-cost-flow-proof.mjs [--bind-input] [--sparse-balances] <query.in|-> <certificate.json|->");
    }
    const [query, certificate] = await Promise.all(args.map(boundedInput));
    console.log(JSON.stringify(prepareBFlowProof(query, certificate, { bindInput, sparseBalances })));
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

function chunkedProof({ arcs, balances, vertices, optimum, flows, potentials, theorem, sparseBalances, checkedPriceCache }) {
  const graph = chunkedGraph({ arcs, balances, vertices });
  const { chunks, names } = graph;
  const declarations = graph.declarations + "def publishedOptimum : Int := " + int(optimum) + "\n";
  const join = (items, prefix, fallback = "[]") => items.length ? items.map(i => prefix + i).join(" ++ ") : fallback;
  const claim = [
    "    (∃ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow ∧ bflowCost flow = publishedOptimum) ∧",
    "      (∀ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow → publishedOptimum ≤ bflowCost flow)"
  ].join("\n");
  const statement = "theorem " + theorem + " :\n" + claim + " := by\n";
  const value = (chunk, f) => chunk.reduce((total, arc, i) => total + f(arc, i), 0n);
  const command = (prefix, suffix = []) => [...prefix, ...suffix].join(", ");
  const interval = "fun row => decide (row.1.lower ≤ row.2 ∧ row.2 ≤ row.1.upper)";
  const netCheck = "fun v => decide (bflowNet winner v = publishedBalance v)";
  const sparse = sparseBalances ? proveSparseBalances(chunks, flows, vertices, names) : undefined;
  const cache = checkedPriceCache ? provePriceCache(vertices, potentials) : undefined;
  const before = [
    "set_option maxRecDepth 16384",
    "set_option maxHeartbeats 4000000",
    "private def prices : BFlowPrices := publishedVertices.zip " + list(potentials.map(int)),
    ...(cache?.checks ?? []),
    ...chunks.flatMap((group, i) => {
      const offset = i * arcChunkSize;
      return [
        "private def flowChunk" + i + " : BFlow := edgeChunk" + i + ".zip " + list(flows.slice(offset, offset + group.length).map(int)),
        decision("align" + i, "flowChunk" + i + ".map Prod.fst = edgeChunk" + i),
        decision("within" + i, "flowChunk" + i + ".all (" + interval + ") = true"),
        decision("cost" + i, "bflowCost (flowChunk" + i + ") = " + int(value(group, (a, j) => a.cost * BigInt(flows[offset + j])))),
        ...(cache ? cache.floor(i, value(group, arc => lowerContribution(arc, potentials, arc.cost))) : [
          decision("floor" + i, "(edgeChunk" + i + ".map (bflowArcFloor prices)).sum = " +
            int(value(group, arc => lowerContribution(arc, potentials, arc.cost))))
        ]),
      ];
    }),
    "private def winner : BFlow := " + join(names, "flowChunk"),
    ...(sparse?.checks ?? vertices.map(v => decision("net" + v, "decide (bflowNet winner " + v + " = publishedBalance " + v + ") = true"))),
    decision("scope", "∀ row ∈ prices, row.1 ∈ publishedVertices"),
    decision("charge", "bflowCharge prices publishedBalance = " + int(charge(balances, potentials))),
    "private theorem packedFeasible : BFlowFeasible publishedArcs publishedVertices publishedBalance winner := by",
    "  refine ⟨?_, ?_, ?_⟩",
    "  · simp only [" + command(["winner", "publishedArcs", "List.map_append"], names.map(i => "align" + i)) + "]",
    "  · intro row member",
    "    have checked : winner.all (" + interval + ") = true := by",
    "      simp only [" + command(["winner", "List.all_append", "Bool.and_self"], names.map(i => "within" + i)) + "]",
    "    exact of_decide_eq_true (List.all_eq_true.mp checked row member)",
    ...(sparse ? [sparse.proof] : [
      "  · intro v member",
      "    have checked : publishedVertices.all (" + netCheck + ") = true := by",
      "      simp only [" + command(["publishedVertices", "List.all_cons", "List.all_nil", "Bool.and_self"], vertices.map(v => "net" + v)) + "]",
      "    exact of_decide_eq_true (List.all_eq_true.mp checked v member)"
    ]),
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
  return { declarations, statement, before, proof, claim };
}

function provePriceCache(vertices, potentials) {
  const n = vertices.length;
  const checks = [
    "private def cachedPrices : Array Int := #" + list(potentials.map(int)),
    "private def cachedPrice (v : Nat) : Int := cachedPrices[v]?.getD 0",
    decision("verticesRange", "publishedVertices = List.range " + n),
    ...vertices.map(v => decision("price" + v, "decide (bflowPrice prices " + v + " = cachedPrice " + v + ") = true")),
    "private theorem pricesAgree : ∀ v < " + n + ", bflowPrice prices v = cachedPrice v := by",
    "  intro v bounded",
    "  have member : v ∈ publishedVertices := by",
    "    rw [verticesRange, List.mem_range]",
    "    exact bounded",
    "  have checked : publishedVertices.all (fun v => decide (bflowPrice prices v = cachedPrice v)) = true := by",
    "    simp only [" + ["publishedVertices", "List.all_cons", "List.all_nil", "Bool.and_self", ...vertices.map(v => "price" + v)].join(", ") + "]",
    "  exact of_decide_eq_true (List.all_eq_true.mp checked v member)",
  ];
  const floor = (i, expected) => [
    decision("arcScope" + i, "∀ arc ∈ edgeChunk" + i + ", arc.source < " + n + " ∧ arc.target < " + n),
    "private theorem floor" + i + " : (edgeChunk" + i + ".map (bflowArcFloor prices)).sum = " + int(expected) + " := by",
    "  rw [bflow_lookup_floor prices cachedPrice edgeChunk" + i + " " + n + " pricesAgree arcScope" + i + "]",
    "  decide +kernel",
  ];
  return { checks, floor };
}

function proveSparseBalances(chunks, flows, vertices, names) {
  const n = vertices.length;
  const net = vertices.map(() => 0n);
  const seed = "(Array.replicate " + n + " 0)";
  let previous = seed;
  const checks = chunks.flatMap((group, i) => {
    for (const [j, arc] of group.entries()) {
      const flow = BigInt(flows[i * arcChunkSize + j]);
      net[arc.source] += flow;
      net[arc.target] -= flow;
    }
    const next = "balanceCheckpoint" + i;
    const start = previous;
    previous = next;
    return [
      "private def " + next + " : Array Int := #" + list(net.map(int)),
      decision("balanceStep" + i, "flowChunk" + i + ".foldl bflowAccumulate " + start + " = " + next),
    ];
  });
  checks.push(
    decision("balanceScope", "∀ v ∈ publishedVertices, v < " + n),
    decision("balanceFinal", previous + " = publishedBalances"),
    "private theorem checkedBalances : winner.foldl bflowAccumulate " + seed + " = publishedBalances := by",
    "  simp only [" + ["winner", "List.foldl_append", ...names.map(i => "balanceStep" + i), "balanceFinal"].join(", ") + "]",
  );
  const proof = "  · exact bflow_net_vector_sound winner publishedVertices publishedBalances " + n + " balanceScope checkedBalances";
  return { checks, proof };
}

function chunkedCutProof(query, cut, direction, theorem) {
  const { declarations, chunks, names } = chunkedGraph(query);
  const side = new Set(cut);
  const mark = direction === "upper" ? -1 : 1;
  const potentials = query.vertices.map(vertex => side.has(vertex) ? mark : 0);
  const floorChunks = chunks.map(group => group.reduce((sum, arc) => sum + lowerContribution(arc, potentials, 0n), 0n));
  const bill = charge(query.balances, potentials);
  const claim = "    ¬ ∃ flow, BFlowFeasible publishedArcs publishedVertices publishedBalance flow";
  const statement = "theorem " + theorem + " :\n" + claim + " := by\n";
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
  return { declarations, statement, before, proof, cutGap, claim };
}

function wireProof(raw, query, claim, checkedTheorem) {
  const { arcs, balances, vertices } = query;
  const header = [`${vertices.length} ${arcs.length}\n`, ...balances.map(balance => balance + "\n")];
  const lines = arcs.map(({ source, target, lower, upper, cost }) => `${source} ${target} ${lower} ${upper} ${cost}\n`);
  if (header.join("") + lines.join("") !== raw) {
    throw new Error("Exact input binding requires canonical decimal rows and LF line endings");
  }
  const { chunks, names } = chunkedGraph(query);
  const declarations = [
    "def publishedWireHead : List String := " + list(header.map(line => JSON.stringify(line))),
    ...chunks.map((group, i) => "def publishedWireChunk" + i + " : List String := " +
      list(lines.slice(i * arcChunkSize, i * arcChunkSize + group.length).map(line => JSON.stringify(line)))),
    "def publishedWire : String := String.join (publishedWireHead ++ " + names.map(i => "publishedWireChunk" + i).join(" ++ ") + ")",
  ].join("\n") + "\n";
  const theorem = checkedTheorem + "_on_original_input";
  const property = "bflowWireText publishedVertices publishedArcs publishedBalances = publishedWire";
  const statement = "theorem " + theorem + " :\n    " + property + " ∧\n    (" + claim.trim() + ") := by\n";
  const checks = [
    decision("wireHead", "bflowWireHeader publishedVertices.length publishedArcs.length publishedBalances = publishedWireHead"),
    ...names.map(i => decision("wireChunk" + i, "edgeChunk" + i + ".map bflowWireArc = publishedWireChunk" + i)),
    "private theorem wireMatches : " + property + " := by",
    "  unfold bflowWireText publishedWire",
    "  rw [wireHead]",
    "  simp only [" + ["publishedArcs", "List.map_append", "List.append_assoc", ...names.map(i => "wireChunk" + i)].join(", ") + "]",
  ].join("\n") + "\n";
  const proof = "  exact ⟨wireMatches, " + checkedTheorem + "⟩\n";
  return { declarations, statement, checks, theorem, proof };
}
