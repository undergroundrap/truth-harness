import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "../../tools/pit-witness.mjs";
import { inspectRegularWireOptimumInputs, renderRegularWireOptimumInputs } from "../../tools/three-route-language-optimum.mjs";
import { planThreeRouteSeries } from "../../tools/three-route-series.mjs";

const lanes = [0, 1, 2];
const hash = raw => createHash("sha256").update(raw).digest("hex");
const j = JSON.stringify;
const int = value => String(value).startsWith("-") ? "(" + String(value) + ")" : String(value);
const list = values => "[" + values.join(", ") + "]";
const arc = ([u, v, cost, mask, symbol]) => "⟨⟨" + [u, v, int(cost), mask].join(", ") + "⟩, " + j(symbol) + "⟩";
const pack = states => states.reduce((key, state) => 3 * key + state, 0);
const states = Array.from({ length: 27 }, (_, state) => [Math.floor(state / 9), Math.floor(state / 3) % 3, state % 3]);

export function enumerateDisjointLocalWords({ offset, query }, budget) {
  const outgoing = Array.from({ length: query.vertex_count }, () => []);
  for (const edge of query.edges) outgoing[edge[0]].push(edge);
  function paths(lane, vertex) {
    if (--budget.remaining < 0) throw new Error("local path traversal budget");
    if (vertex === query.targets[lane]) return [{ vertices: [vertex + offset], labels: [], cost: 0n }];
    return outgoing[vertex].filter(edge => (edge[3] & (1 << lane)) !== 0).flatMap(([, to, cost, , label]) =>
      paths(lane, to).map(path =>
        ({ vertices: [vertex + offset, ...path.vertices], labels: [label, ...path.labels], cost: BigInt(cost) + path.cost })));
  }
  const [one, two, three] = lanes.map(lane => paths(lane, query.sources[lane]));
  const triples = [];
  for (const a of one) for (const b of two) for (const c of three) {
    if (--budget.remaining < 0) throw new Error("local tuple budget");
    budget.local_tuple_checks++;
    const vertices = [...a.vertices, ...b.vertices, ...c.vertices];
    if (new Set(vertices).size === vertices.length) triples.push([a, b, c]);
  }
  return triples;
}

function bellmanHints(query, plan) {
  const { blocks, separators } = plan;
  const layers = Array(blocks.length + 1);
  const budget = { remaining: 100000, local_tuple_checks: 0 };
  const words = blocks.map(block => enumerateDisjointLocalWords(block, budget));
  const metrics = { local_word_replays: words.length, local_tuple_checks: budget.local_tuple_checks,
    local_disjoint_tuples: words.reduce((sum, row) => sum + row.length, 0), min_plus_trials: 0 };
  const initialMap = new Map(query.alphabet.map((symbol, index) => [symbol, index]));
  const follow = (lane, state, symbol) => query.automata[lane].transitions[state][initialMap.get(symbol)];
  layers[blocks.length] = Array(27).fill("0");
  for (let index = blocks.length - 1; index >= 0; index--) {
    const bridge = separators[index];
    const cost = bridge?.crossings.reduce((sum, edge) => sum + BigInt(edge[2]), 0n) ?? 0n;
    layers[index] = states.map(initial => {
      let minimum = null;
      for (const triple of words[index]) {
        const final = triple.map(({ labels }, lane) => labels.reduce((state, symbol) =>
          follow(lane, state, symbol), initial[lane]));
        if (!bridge && !final.every((state, lane) => query.automata[lane].accepting.includes(state))) continue;
        const next = bridge ? pack(final.map((state, lane) => follow(lane, state, bridge.crossings[lane][4]))) : 0;
        const tail = layers[index + 1][next];
        if (tail === null) continue;
        const candidate = triple.reduce((total, { cost }) => total + cost, cost + BigInt(tail));
        if (minimum === null || candidate < minimum) minimum = candidate;
        metrics.min_plus_trials++;
      }
      return minimum === null ? null : String(minimum);
    });
  }
  return { layers, metrics, words };
}

const theorem = [
  "set_option maxRecDepth 16384 in",
  "set_option maxHeartbeats 2500000 in",
  "theorem three_wire_language_separator_optimum :",
  "    ∃ query witness, rwJsonQuery query = canonicalRegularQuery ∧ rwJsonWitness witness = canonicalRegularWitness ∧",
  "      query.alphabet = canonicalRegularAlphabet ∧ rwQueryWellFormed query = true ∧",
  "      witness.cost = canonicalRegularCost ∧ RegularWireOptimal query witness := by"
].join("\n");

function renderSplitFrames(query, plan, originalStages) {
  const frames = plan.blocks.map((_, index) => "frameQuery" + index);
  const tails = plan.blocks.map((_, index) => "tailBridges" + index);
  const bridges = plan.separators.map((_, index) => "planBridge" + index);
  const bridgeDefs = plan.separators.map(({ cut, crossings }, index) =>
    "private def " + bridges[index] + " : RWGraphBridge := ⟨" + [cut, ...crossings.map(arc)].join(", ") + "⟩");
  const tailDefs = [...tails.entries()].reverse().map(([index, name]) =>
    "private def " + name + " : List RWGraphBridge := " +
      (index === tails.length - 1 ? "[]" : bridges[index] + " :: " + tails[index + 1]));
  const frameDefs = plan.blocks.map(({ offset, query: block }, index) => {
    if (index === 0) return "private def " + frames[index] + " : RegularWireQuery := regularQuery";
    const [source0, source1, source2] = block.sources.map(vertex => vertex + offset);
    const edges = query.edges.filter(edge => edge[0] >= offset).map(arc);
    return "private def " + frames[index] + " : RegularWireQuery :=\n" +
      "  { regularQuery with source0 := " + source0 + ", source1 := " + source1 + ", source2 := " + source2 +
      ", edges := " + list(edges) + " }";
  });
  const checks = [...frames.entries()].reverse().flatMap(([index, frame]) => {
    const tail = tails[index], nextFrame = frames[index + 1], nextTail = tails[index + 1];
    const bridge = bridges[index], next = index + 1;
    const closure = "private theorem stageClosure" + index + " : rwGraphStages " + frame + " " + tail +
      " = " + list(originalStages.slice(index)) + " :=";
    const planCheck = "private theorem planAllowed" + index + " : rwGraphPlanCheck " + frame + " " + tail + " = true :=";
    if (!bridge) return [closure + " rfl", planCheck + " rfl"];
    return [
      "set_option maxRecDepth 8192 in",
      "private theorem leftBound" + index + " : rwGraphLeft " + frame + " " + bridge + " = blockQuery" + index + " := rfl",
      "set_option maxRecDepth 8192 in",
      "private theorem rightBound" + index + " : rwGraphRight " + frame + " " + bridge + " = " + nextFrame + " := rfl",
      "set_option maxRecDepth 8192 in",
      closure + " by",
      "  change ((fun state => (rwJointLocal (rwGraphLeft " + frame + " " + bridge + ") state).map " +
        "(rwGraphBridgeMove " + frame + " " + bridge + ")) :: " +
        "rwGraphStages (rwGraphRight " + frame + " " + bridge + ") " + nextTail + ") = _",
      "  rw [leftBound" + index + ", rightBound" + index + ", stageClosure" + next + "]",
      "  rfl",
      "set_option maxRecDepth 8192 in",
      "set_option maxHeartbeats 2000000 in",
      "private theorem cutAllowed" + index + " : rwBridgeChecks " + frame + " " + bridge + " = true := by decide +kernel",
      planCheck + " by",
      "  change (rwBridgeChecks " + frame + " " + bridge + " && rwGraphPlanCheck (rwGraphRight " + frame + " " +
        bridge + ") " + nextTail + ") = true",
      "  rw [cutAllowed" + index + ", rightBound" + index + ", planAllowed" + next + "]",
      "  rfl"
    ];
  });
  return {
    defs: [...bridgeDefs, ...tailDefs, "private def bridgePlan : List RWGraphBridge := " + tails[0], ...frameDefs],
    checks,
    moves: bridges.map((bridge, index) => "rwGraphBridgeMove " + frames[index] + " " + bridge)
  };
}

export function prepareGraphOptimum(raw, witnessRaw, cuts, { corruptRoot = false } = {}) {
  const input = inspectRegularWireOptimumInputs(raw, witnessRaw);
  if (input.failure) throw new Error(input.failure.condition);
  const { query, witness } = input;
  if (query.automata.some(dfa => dfa.transitions.length !== 3)) throw new Error("three states per automaton required");
  const plan = planThreeRouteSeries(query, cuts);
  if (plan.failure) throw new Error(plan.failure.condition);
  const { layers, metrics, words } = bellmanHints(query, plan);
  const initialKey = pack(query.automata.map(dfa => dfa.initial));
  if (layers[0][initialKey] !== witness.cost) throw new Error("witness does not meet recomputed floor");
  if (corruptRoot) layers[0][initialKey] = String(BigInt(witness.cost) - 1n);
  const { trusted, decoded, proof } = renderRegularWireOptimumInputs(input);
  const layerNames = layers.map((_, index) => "hintLayer" + index);
  const later = list(layerNames.slice(1));
  const stageNames = plan.blocks.map((_, index) => "stage" + index);
  const originalStages = plan.blocks.map((_, index) => "originalStage" + index);
  // Check each slice separately when the nested graph restrictions grow.
  const frames = plan.blocks.length > 8 ? renderSplitFrames(query, plan, originalStages) : undefined;
  const stageType = "RWGraphPhase → List (RWGraphPhase × Int)";
  const chunks = Array.from({ length: 9 }, (_, index) => states.slice(3 * index, 3 * index + 3).map(pack));
  const chunkNames = chunks.map((_, index) => "phaseChunk" + index);
  const stageEquations = plan.blocks.flatMap(({ offset, query: block }, index) => {
    const stage = stageNames[index];
    const [source0, source1, source2] = block.sources.map(v => v + offset);
    const [target0, target1, target2] = block.targets.map(v => v + offset);
    const edges = block.edges.map(([u, v, ...attributes]) => arc([u + offset, v + offset, ...attributes]));
    const local = "blockQuery" + index;
    const bridge = plan.separators[index];
    const wordList = "localWords" + index;
    const literalWord = ({ vertices, labels, cost }) => "⟨" + [list(vertices), list(labels.map(j)), int(cost)].join(", ") + "⟩";
    const bridgeMove = bridge ? (frames?.moves[index] ??
      "rwGraphBridgeMove regularQuery ⟨" + [bridge.cut, ...bridge.crossings.map(arc)].join(", ") + "⟩") : null;
    return [
      "private def " + local + " : RegularWireQuery :=",
      "  { regularQuery with source0 := " + source0 + ", source1 := " + source1 + ", source2 := " + source2 +
        ", target0 := " + target0 + ", target1 := " + target1 + ", target2 := " + target2 + ", edges := " + list(edges) + " }",
      "private def " + originalStages[index] + " : " + stageType + " :=",
      bridge ? "  fun state => (rwJointLocal " + local + " state).map (" + bridgeMove + ")" : "  rwGraphEnd " + local,
      "private def " + wordList + " : List RWWordTriple := " +
        list(words[index].map(triple => "⟨" + triple.map(literalWord).join(", ") + "⟩")),
      "set_option maxRecDepth 8192 in",
      "set_option maxHeartbeats 1000000 in",
      "private theorem " + wordList + "_bound : rwLocalWordTriples " + local + " = " + wordList + " := by decide +kernel",
      "private def " + stage + " : " + stageType + " := fun state =>",
      "  let triples := " + wordList + ".map (rwRunTriple " + local + " state)",
      bridge ? "  triples.map (" + bridgeMove + ")" : "  rwGraphEndFromTriples " + local + " triples",
      "private theorem " + stage + "_link : " + originalStages[index] + " = " + stage + " := by",
      "  funext state",
      "  simp only [" + originalStages[index] + ", " + stage + (bridge ? "" : ", rwGraphEnd") +
        ", rwJointLocal, " + wordList + "_bound]"
    ];
  });
  const cellProofs = stageNames.flatMap((stage, index) => {
    const layer = layerNames[index], next = layerNames[index + 1];
    const row = "fun state => decide (" + layer + " state = rwCostRow (" + stage + " state) " + next + ")";
    const cells = chunks.map((_, key) => stage + "_chunk_" + key);
    return [
      ...cells.flatMap((name, key) => [
        "set_option maxRecDepth 4096 in",
        "set_option maxHeartbeats 800000 in",
        "private theorem " + name + " : " + chunkNames[key] + ".all (" + row + ") = true := by decide +kernel"
      ]),
      "private theorem " + stage + "_row : (List.finRange 27).all (" + row + ") = true := by",
      "  rw [phaseDomain]",
      "  simp only [List.all_append, " + cells.join(", ") + ", Bool.and_self]"
    ];
  });
  decoded.push(
    ...(frames?.defs ?? ["private def bridgePlan : List RWGraphBridge := " + list(plan.separators.map(({ cut, crossings }) =>
      "⟨" + [cut, ...crossings.map(arc)].join(", ") + "⟩"))]),
    ...layers.map((row, index) => "private def " + layerNames[index] + " (state : RWGraphPhase) : Option Int :=\n" +
      "  (" + list(row.map(value => value === null ? "none" : "some " + int(value))) + " : List (Option Int))[state.val]?.getD none"),
    ...stageEquations,
    ...(frames?.checks ?? []),
    ...chunks.map((chunk, index) => "private def " + chunkNames[index] + " : List RWGraphPhase := " + list(chunk)),
    "private theorem phaseDomain : List.finRange 27 = " + chunkNames.join(" ++ ") + " := rfl",
    ...cellProofs,
    "set_option maxRecDepth 8192 in",
    "private theorem stagesBound : rwGraphStages regularQuery bridgePlan = " + list(stageNames) + " := by",
    "  have original : rwGraphStages regularQuery bridgePlan = " + list(originalStages) +
      " := " + (frames ? "stageClosure0" : "rfl"),
    "  simpa only [" + stageNames.map(stage => stage + "_link").join(", ") + "] using original",
    "private theorem tableSound : rwBellmanCheck rwGraphDone (rwGraphStages regularQuery bridgePlan) (hintLayer0 :: " + later + ") = true := by",
    "  rw [stagesBound]",
    ...stageNames.map(stage => "  refine rw_bellman_check_cons _ _ _ _ _ " + stage + "_row ?_"),
    "  decide"
  );
  proof.push(
    "  · exact rw_graph_bellman_lower regularQuery bridgePlan (by decide) " +
      (frames ? "planAllowed0" : "(by decide)") + " (by decide) (by decide) (by decide)",
    "      hintLayer0 " + later + " tableSound " + int(witness.cost) + " (by decide)"
  );
  const models = new URL("../../docs/examples/lean-three-route-wire/", import.meta.url);
  const files = ["Model.lean", "Regular.lean", "RegularSeries.lean", "RegularMinPlus.lean", "RegularGraph.lean"];
  const commonModel = files.map((file, index) => {
    const source = readFileSync(new URL(file, models), "utf8").replace(/\r\n/gu, "\n").trimEnd();
    return index === 0 ? source : source.replace(/^import Std\n+/u, "");
  }).join("\n\n");
  const common = commonModel + "\n\n" + trusted.join("\n") + "\n\n";
  const challenge_source = common + theorem + "\n  sorry\n";
  const decisionPrefix = frames ? "by decide" : ":= by decide";
  const solution_source = common.replace("import Std\n", "import Std\n\nset_option Elab.async false\n") +
    decoded.join("\n") + "\n\n" + theorem + "\n" + proof.join("\n").replaceAll(decisionPrefix, decisionPrefix + " +kernel") + "\n";
  return { theorem: "three_wire_language_separator_optimum", metrics, layers, challenge_sha256: hash(challenge_source),
    solution_sha256: hash(solution_source), challenge_source, solution_source };
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  const [query, witness, cuts, control] = args;
  try {
    if (args.length < 3 || args.length > 4 || (control && control !== "--corrupt-root")) {
      throw new Error("expected query, witness, JSON cuts and optional --corrupt-root");
    }
    const [raw, witnessRaw] = await Promise.all([boundedInput(query), boundedInput(witness)]);
    const prepared = prepareGraphOptimum(raw, witnessRaw, JSON.parse(cuts), { corruptRoot: control === "--corrupt-root" });
    console.log(JSON.stringify(prepared));
  } catch (error) {
    console.log(JSON.stringify({ status: "rejected", reason: error.message }));
    process.exitCode = 1;
  }
}
