import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inspectRegularWireOptimumInputs, renderRegularWireOptimumInputs } from "../../tools/three-route-language-optimum.mjs";
import { enumerateDisjointLocalWords } from "../three-route-language-graph-proof/prepare-proof.mjs";

const lanes = [0, 1, 2];
const hash = raw => createHash("sha256").update(raw).digest("hex");
const int = value => String(value).startsWith("-") ? "(" + value + ")" : String(value);
const list = values => "[" + values.join(", ") + "]";
const arc = ([u, v, cost, mask, letter]) => "⟨⟨" + [u, v, int(cost), mask].join(", ") + "⟩, " + JSON.stringify(letter) + "⟩";
const packed = ({ ports, state }) => "⟨" + [...ports, 9 * state].join(", ") + "⟩";
const key = ({ ports, state }) => [...ports, state].join(",");
const final = { ports: [0, 0, 0], state: 0 };

function tableFor(q, cuts, allowSkips) {
  if (!Array.isArray(cuts) || !cuts.length || cuts.some((cut, i) => !Number.isInteger(cut) ||
    cut < 0 || (i && cuts[i - 1] >= cut)) || Math.max(...q.sources) > cuts[0] || Math.min(...q.targets) <= cuts.at(-1)) {
    throw new Error("invalid serial cuts");
  }
  const levels = [...cuts, q.vertex_count - 1];
  const segments = levels.map((end, i) => q.edges.filter(([u, v]) => u > (levels[i - 1] ?? -1) && v <= end));
  const pending = cuts.map((cut, i) => {
    const previous = cuts[i - 1] ?? -1, next = levels[i + 1];
    const crosses = q.edges.filter(([u, v]) => u > previous && u <= cut && v > cut);
    if (!allowSkips && crosses.some(([, target]) => target > next)) throw new Error("an edge skips a block");
    const all = lanes.map(lane => crosses.filter(arc => arc[3] & (1 << lane)));
    if (all.some(list => list.length > 4 || (!allowSkips && !list.length))) throw new Error("crossing width outside proof budget");
    return all;
  });
  function choicesFor(layer, input, starts) {
    const all = pending[layer].map((arcs, lane) => input.ports[lane] > levels[layer] ? [null] : arcs);
    return all[0].flatMap(a => all[1].flatMap(b => all[2].flatMap(c => {
      const entries = [a, b, c];
      const left = entries.map((edge, lane) => edge?.[0] ?? starts[lane]);
      const right = entries.map((edge, lane) => edge?.[1] ?? input.ports[lane]);
      if (new Set(left).size !== 3 || new Set(right).size !== 3) return [];
      return [{ left, right, fee: entries.reduce((sum, edge) => sum + (edge ? BigInt(edge[2]) : 0n), 0n), letter: a?.[4] }];
    })));
  }
  const work = { path_nodes: 0, local_tuple_products: 0, distinct_profiles: 0, checked_successors: 0 };
  const localBudget = { remaining: 100000, local_tuple_checks: 0 };
  const first = q.automata[0];
  const cache = new Map();
  const rows = Array.from({ length: levels.length + 1 }, () => new Map());
  const go = (position, letter) => first.transitions[position][q.alphabet.indexOf(letter)];
  function visit(layer, input) {
    const id = key(input);
    if (rows[layer].has(id)) return rows[layer].get(id);
    let bound, count = 0n;
    if (layer === levels.length) {
      bound = 0n;
      count = 1n;
    }
    else {
      const starts = input.ports.map((vertex, lane) => vertex > levels[layer] ? q.vertex_count + lane : vertex);
      const bridges = layer < cuts.length ? choicesFor(layer, input, starts) : [null];
      for (const bridge of bridges) {
        const targets = bridge?.left ?? q.targets;
        const profileKey = [layer, ...starts, ...targets].join(",");
        if (!cache.has(profileKey)) {
          const local = { vertex_count: q.vertex_count, sources: starts, targets, edges: segments[layer] };
          const triples = enumerateDisjointLocalWords({ offset: 0, query: local }, localBudget);
          cache.set(profileKey, triples.map(([a, b, c]) => ({ letters: a.labels, cost: a.cost + b.cost + c.cost })));
          work.distinct_profiles++;
        }
        for (const { letters, cost } of cache.get(profileKey)) {
          const arrived = letters.reduce(go, input.state);
          if (!bridge && !first.accepting.includes(arrived)) continue;
          if (++work.checked_successors > 100000) throw new Error("sparse successor budget");
          const tail = visit(layer + 1, bridge ? { ports: bridge.right,
            state: bridge.letter === undefined ? arrived : go(arrived, bridge.letter) } : final);
          if (tail.floor === undefined) continue;
          const candidate = cost + (bridge?.fee ?? 0n) + tail.floor;
          if (bound === undefined || candidate < bound) {
            bound = candidate;
            count = tail.count;
          } else if (candidate === bound) count += tail.count;
        }
      }
    }
    const entry = { ...input, floor: bound, count };
    rows[layer].set(id, entry);
    return entry;
  }
  const root = visit(0, { ports: q.sources, state: first.initial });
  work.local_tuple_products = localBudget.local_tuple_checks;
  work.path_nodes = 100000 - localBudget.remaining - work.local_tuple_products;
  return { bound: root.floor, count: root.count, rows: rows.map(row => [...row.values()]), work };
}

const statement = [
  "set_option maxRecDepth 16384 in",
  "set_option maxHeartbeats 2500000 in",
  "theorem three_wire_sparse_crossing_optimum :",
  "    ∃ query witness, rwJsonQuery query = canonicalRegularQuery ∧ rwJsonWitness witness = canonicalRegularWitness ∧",
  "      query.alphabet = canonicalRegularAlphabet ∧ rwQueryWellFormed query = true ∧",
  "      witness.cost = canonicalRegularCost ∧ RegularWireOptimal query witness := by"
].join("\n");

export function prepareBranchedOptimum(raw, witnessRaw, cuts, {
  missingCell = false, allowSkips = false, expectedCount, corruptCount = false, physicalUpper = false
} = {}) {
  if (typeof missingCell !== "boolean" || typeof allowSkips !== "boolean" || typeof corruptCount !== "boolean" ||
      typeof physicalUpper !== "boolean" || (corruptCount && expectedCount === undefined) ||
      (physicalUpper && (!allowSkips || expectedCount === undefined))) throw new Error("invalid proof preparation options");
  const input = inspectRegularWireOptimumInputs(raw, witnessRaw);
  if (input.failure) throw new Error(input.failure.condition);
  const { query, witness } = input;
  const width = query.automata[0].transitions.length;
  if (width > 3 || (!allowSkips && width !== 3)) throw new Error("three states required in lane zero");
  const { rows, bound, count, work } = tableFor(query, cuts, allowSkips);
  if (String(bound) !== witness.cost) throw new Error("relaxed languages leave a cost gap");
  if (expectedCount !== undefined && (typeof expectedCount !== "string" || expectedCount !== String(count))) {
    throw new Error("transition count differs from the expected claim");
  }
  const countMode = expectedCount !== undefined;
  if (corruptCount) {
    const victim = rows[1].find(entry => entry.count > 0n);
    if (!victim) throw new Error("fixture has no positive successor count");
    victim.count--;
  }
  if (missingCell) {
    if (allowSkips) {
      const layer = rows.findIndex((row, index) => cuts[index] !== undefined &&
        row.some(entry => entry.ports.some(port => port > cuts[index])));
      if (layer < 1) throw new Error("fixture has no reachable carried-port entry");
      const cell = rows[layer].findIndex(entry => entry.ports.some(port => port > cuts[layer]));
      rows[layer].splice(cell, 1);
    } else rows[1].shift();
  }
  const stepName = allowSkips ? "rwTransitStep" : "rwBranchedStep";
  const stageListName = allowSkips ? "rwTransitStages" : "rwBranchedStages";
  const theorem = physicalUpper ? "three_wire_physical_count_upper" : countMode ? "three_wire_graph_transition_count" :
    allowSkips ? "three_wire_carried_port_optimum" : "three_wire_sparse_crossing_optimum";
  const theoremStatement = countMode ? [
    "set_option maxRecDepth 16384 in",
    "set_option maxHeartbeats 2500000 in",
    "theorem " + theorem + " :",
    "    ∃ query, rwJsonQuery query = canonicalRegularQuery ∧ query.alphabet = canonicalRegularAlphabet ∧",
    "      rwQueryWellFormed query = true ∧",
    ...(physicalUpper ? ["      RWPhysicalMultiplicityAtMost query canonicalRegularCost canonicalCount := by"] : [
      "      rwExactSuffixCount rwBranchedDone (" + stageListName + " (rwForgetLastTwoLanguages query) canonicalCuts)",
      "        (rwBranchedInitial (rwForgetLastTwoLanguages query)) canonicalRegularCost = canonicalCount := by"
    ])
  ].join("\n") : statement.replace("three_wire_sparse_crossing_optimum", theorem);
  const { trusted, decoded, proof } = renderRegularWireOptimumInputs(input);
  const frames = rows.slice(1).map((_, i) => "stageFrame" + i);
  const tails = frames.map((_, i) => "stageCuts" + i);
  const stages = frames.map((_, i) => "sparseStage" + i);
  const layers = rows.map((_, i) => "floorLayer" + i);
  const entries = rows.map((row, i) => row.map((_, j) => "floorCell" + i + "_" + j));
  function frameAndStage(index) {
    const frame = frames[index];
    if (!index) return "private def " + frame + " : RegularWireQuery := relaxedGraph";
    const edges = query.edges.filter(([u]) => u > cuts[index - 1]).map(arc);
    return "private def " + frame + " : RegularWireQuery := { relaxedGraph with edges := " + list(edges) + " }";
  }
  const phaseDeclarations = frames.flatMap((_, index) => [
    frameAndStage(index),
    "private def " + tails[index] + " : List Nat := " + list(cuts.slice(index)),
    "private def " + stages[index] + " : RWBranchedState → List (RWBranchedState × Int) := " +
      (index < cuts.length ? stepName + " " + frames[index] + " " + cuts[index] : "rwBranchedEnd " + frames[index])
  ]);
  const shapeChecks = [...frames.entries()].reverse().flatMap(([index, frame]) => {
    const tail = tails[index], stage = stages[index];
    const stagesDecl = "private theorem stageList" + index + " : " + stageListName + " " + frame + " " + tail +
      " = " + list(stages.slice(index)) + " :=";
    const planDecl = "private theorem validPlan" + index + " : rwBranchedPlan " + frame + " " + tail + " = true :=";
    if (index === cuts.length) return [stagesDecl + " rfl", ...(allowSkips ? [] : [planDecl + " rfl"])];
    const cut = cuts[index], next = index + 1;
    return [
      "set_option maxRecDepth 8192 in",
      "private theorem rightFrame" + index + " : rwBranchedLater " + frame + " " + cut + " = " + frames[next] + " := rfl",
      stagesDecl + " by",
      "  change " + stage + " :: " + stageListName + " (rwBranchedLater " + frame + " " + cut + ") " + tails[next] + " = _",
      "  rw [rightFrame" + index + ", stageList" + next + "]",
      ...(allowSkips ? [] : [
      "set_option maxRecDepth 8192 in",
      "private theorem adjacent" + index + " : (decide (" + cut + " < " + frame + ".target0 ∧ " +
        cut + " < " + frame + ".target1 ∧ " + cut + " < " + frame + ".target2) && rwBranchedAdjacent " +
        frame + " " + cut + " " + tails[next] + ") = true := by decide +kernel",
      planDecl + " by",
      "  change ((decide (" + cut + " < " + frame + ".target0 ∧ " + cut + " < " + frame + ".target1 ∧ " + cut + " < " +
        frame + ".target2) && rwBranchedAdjacent " + frame + " " + cut + " " + tails[next] + ") && rwBranchedPlan " +
        "(rwBranchedLater " + frame + " " + cut + ") " + tails[next] + ") = true",
      "  rw [adjacent" + index + ", rightFrame" + index + ", validPlan" + next + "]",
      "  rfl"
      ])
    ];
  });
  const floorDefs = rows.flatMap((row, i) => [
    ...row.map((entry, j) => "private def " + entries[i][j] + " : RWBranchedState × Option Int := (" +
      packed(entry) + ", " + (entry.floor === undefined ? "none" : "some " + int(entry.floor)) + ")"),
    "private def " + layers[i] + " : List (RWBranchedState × Option Int) := " + list(entries[i])
  ]);
  const rowProofs = stages.flatMap((stage, i) => {
    const test = "rwPartialEntryCheck " + stage + " " + layers[i + 1];
    const checks = entries[i].map((_, j) => "cellChecked" + i + "_" + j);
    return [
      ...checks.flatMap((name, j) => [
        "set_option maxRecDepth 8192 in",
        "set_option maxHeartbeats 2500000 in",
        "private theorem " + name + " : " + test + " " + entries[i][j] + " = true := by decide +kernel"
      ]),
      "private theorem floorChecked" + i + " : " + layers[i] + ".all (" + test + ") = true := by",
      "  simp only [" + [layers[i], "List.all_cons", "List.all_nil", ...checks, "Bool.and_self"].join(", ") + "]"
    ];
  });
  const pending = list(layers.slice(1));
  decoded.push(
    "private def relaxedGraph : RegularWireQuery := rwForgetLastTwoLanguages regularQuery",
    ...phaseDeclarations, ...shapeChecks, ...floorDefs, ...rowProofs,
    "private theorem sparseProof : rwPartialCheck rwBranchedDone (" + stageListName + " relaxedGraph " + tails[0] +
      ") (floorLayer0 :: " + pending + ") = true := by",
    "  rw [show " + stageListName + " relaxedGraph " + tails[0] + " = " + list(stages) + " from stageList0]",
    ...stages.map((_, i) => "  refine rw_partial_check_cons _ _ _ _ _ _ floorChecked" + i + " ?_"),
    "  decide +kernel"
  );
  proof.push(
    "  · apply rw_relaxed_languages_lower regularQuery regularWitness.cost",
    ...(allowSkips ? [
      "    exact rw_transit_table_lower relaxedGraph " + tails[0] + " (by decide) (by decide) (by decide) (by decide) (by decide)",
      "      floorLayer0 " + pending + " sparseProof " + int(witness.cost) + " (by decide)"
    ] : [
      "    exact rw_branched_table_lower relaxedGraph " + tails[0] + " (by decide) validPlan0 (by decide) (by decide) (by decide)",
      "      (by unfold RWStartsBefore " + tails[0] + "; decide) floorLayer0 " + pending +
        " sparseProof " + int(witness.cost) + " (by decide)"
    ])
  );
  const countProof = [];
  if (countMode) {
    trusted.push("def canonicalCuts : List Nat := " + list(cuts), "def canonicalCount : Nat := " + expectedCount);
    const counters = rows.map((_, i) => "countLayer" + i);
    const counterTail = list(counters.slice(1));
    decoded.push(
      ...rows.map((row, i) => "private def " + counters[i] + " : List (RWBranchedState × Nat) := " +
        list(row.map(entry => "(" + packed(entry) + ", " + entry.count + ")"))),
      ...stages.flatMap((stage, i) => {
        const test = "rwTightEntryCheck " + stage + " " + layers[i + 1] + " " + counters[i] + " " + counters[i + 1];
        const checks = entries[i].map((_, j) => "tightCell" + i + "_" + j);
        return [
          ...checks.flatMap((name, j) => [
            "set_option maxRecDepth 8192 in",
            "set_option maxHeartbeats 2500000 in",
            "private theorem " + name + " : " + test + " " + entries[i][j] + " = true := by decide +kernel"
          ]),
          "private theorem countsChecked" + i + " : " + layers[i] + ".all (" + test + ") = true := by",
          "  simp only [" + [layers[i], "List.all_cons", "List.all_nil", ...checks, "Bool.and_self"].join(", ") + "]"
        ];
      }),
      "private theorem countsProof : rwTightCheck rwBranchedDone (" + stageListName + " relaxedGraph " + tails[0] +
        ") (floorLayer0 :: " + pending + ") (countLayer0 :: " + counterTail + ") = true := by",
      "  rw [show " + stageListName + " relaxedGraph " + tails[0] + " = " + list(stages) + " from stageList0]",
      ...stages.map((_, i) => "  refine rw_tight_check_cons _ _ _ _ _ _ _ _ _ countsChecked" + i + " ?_"),
      "  decide +kernel"
    );
    countProof.push(
      "  have graphParts : rwQueryParts regularQuery = canonicalRegularQueryParts := by decide",
      "  refine ⟨regularQuery, congrArg String.join graphParts, rfl, by decide, ?_⟩",
      "  have counted := rw_sparse_tight_count_sound rwBranchedDone (" + stageListName + " relaxedGraph " + tails[0] +
        ") floorLayer0 " + pending,
      "    countLayer0 " + counterTail + " sparseProof countsProof (rwBranchedInitial relaxedGraph) canonicalRegularCost (by decide)",
      ...(physicalUpper ? [
        "  exact rw_checked_count_gives_physical_upper regularQuery canonicalCuts canonicalRegularCost canonicalCount",
        "    (by decide) (by decide) (by decide) (counted.trans (by decide))"
      ] : ["  exact counted.trans (by decide)"])
    );
  }
  const models = new URL("../../docs/examples/lean-three-route-wire/", import.meta.url);
  const readModel = file => readFileSync(new URL(file, models), "utf8").replace(/\r\n/gu, "\n");
  const files = ["Model.lean", "Regular.lean", "RegularSeries.lean", "RegularMinPlus.lean", "RegularGraph.lean"];
  const base = files.map((file, index) => {
    const source = readModel(file).trimEnd();
    return index === 0 ? source : source.replace(/^import Std\n+/u, "");
  }).join("\n\n");
  const commonModel = base + "\n\n" + readModel("RegularMulti.lean") + "\n\n" + readModel("RegularSparse.lean") +
    (allowSkips ? "\n\n" + readModel("RegularTransit.lean") : "") +
    (countMode ? "\n\n" + readModel("RegularCount.lean") : "") +
    (physicalUpper ? "\n\n" + readModel("RegularPhysicalCount.lean") : "");
  const common = commonModel.trimEnd() + "\n\n" + trusted.join("\n") + "\n\n";
  const challenge_source = common + theoremStatement + "\n  sorry\n";
  const solution_source = common.replace("import Std\n", "import Std\n\nset_option Elab.async false\n") +
    decoded.join("\n") + "\n\n" + theoremStatement + "\n" +
    (countMode ? countProof : proof).join("\n").replaceAll("by decide", "by decide +kernel") + "\n";
  return { theorem, work, state_counts: rows.map(layer => layer.length), ...(countMode ? { count: expectedCount } : {}),
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source), challenge_source, solution_source };
}
