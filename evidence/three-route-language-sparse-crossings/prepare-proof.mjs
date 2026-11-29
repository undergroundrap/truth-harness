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

function tableFor(q, cuts) {
  if (!Array.isArray(cuts) || !cuts.length || cuts.some((cut, i) => !Number.isInteger(cut) ||
    cut < 0 || (i && cuts[i - 1] >= cut)) || Math.max(...q.sources) > cuts[0] || Math.min(...q.targets) <= cuts.at(-1)) {
    throw new Error("invalid serial cuts");
  }
  const levels = [...cuts, q.vertex_count - 1];
  const segments = levels.map((end, i) => q.edges.filter(([u, v]) => u > (levels[i - 1] ?? -1) && v <= end));
  const choices = cuts.map((cut, i) => {
    const previous = cuts[i - 1] ?? -1, next = levels[i + 1];
    const crosses = q.edges.filter(([u, v]) => u > previous && u <= cut && v > cut);
    if (crosses.some(([, target]) => target > next)) throw new Error("an edge skips a block");
    const all = lanes.map(lane => crosses.filter(arc => arc[3] & (1 << lane)));
    if (all.some(list => list.length > 4 || !list.length)) throw new Error("crossing width outside proof budget");
    return all[0].flatMap(a => all[1].flatMap(b => all[2].flatMap(c => {
      const entries = [a, b, c];
      const left = entries.map(arc => arc[0]), right = entries.map(arc => arc[1]);
      if (new Set(left).size !== 3 || new Set(right).size !== 3) return [];
      return [{ left, right, fee: entries.reduce((sum, arc) => sum + BigInt(arc[2]), 0n), letter: a[4] }];
    })));
  });
  const work = { path_nodes: 0, local_tuple_products: 0, distinct_profiles: 0, checked_successors: 0 };
  const localBudget = { remaining: 100000, local_tuple_checks: 0 };
  const first = q.automata[0];
  const cache = new Map();
  const rows = Array.from({ length: levels.length + 1 }, () => new Map());
  const go = (position, letter) => first.transitions[position][q.alphabet.indexOf(letter)];
  function visit(layer, input) {
    const id = key(input);
    if (rows[layer].has(id)) return rows[layer].get(id).floor;
    let bound;
    if (layer === levels.length) bound = 0n;
    else for (const bridge of choices[layer] ?? [null]) {
      const targets = bridge?.left ?? q.targets;
      const profileKey = [layer, ...input.ports, ...targets].join(",");
      if (!cache.has(profileKey)) {
        const local = { vertex_count: q.vertex_count, sources: input.ports, targets, edges: segments[layer] };
        const triples = enumerateDisjointLocalWords({ offset: 0, query: local }, localBudget);
        cache.set(profileKey, triples.map(([a, b, c]) => ({ letters: a.labels, cost: a.cost + b.cost + c.cost })));
        work.distinct_profiles++;
      }
      for (const { letters, cost } of cache.get(profileKey)) {
        const arrived = letters.reduce(go, input.state);
        if (!bridge && !first.accepting.includes(arrived)) continue;
        if (++work.checked_successors > 100000) throw new Error("sparse successor budget");
        const tail = visit(layer + 1, bridge ? { ports: bridge.right, state: go(arrived, bridge.letter) } : final);
        if (tail === undefined) continue;
        const candidate = cost + (bridge?.fee ?? 0n) + tail;
        if (bound === undefined || candidate < bound) bound = candidate;
      }
    }
    rows[layer].set(id, { ...input, floor: bound });
    return bound;
  }
  const bound = visit(0, { ports: q.sources, state: first.initial });
  work.local_tuple_products = localBudget.local_tuple_checks;
  work.path_nodes = 100000 - localBudget.remaining - work.local_tuple_products;
  return { bound, rows: rows.map(row => [...row.values()]), work };
}

const statement = [
  "set_option maxRecDepth 16384 in",
  "set_option maxHeartbeats 2500000 in",
  "theorem three_wire_sparse_crossing_optimum :",
  "    ∃ query witness, rwJsonQuery query = canonicalRegularQuery ∧ rwJsonWitness witness = canonicalRegularWitness ∧",
  "      query.alphabet = canonicalRegularAlphabet ∧ rwQueryWellFormed query = true ∧",
  "      witness.cost = canonicalRegularCost ∧ RegularWireOptimal query witness := by"
].join("\n");

export function prepareBranchedOptimum(raw, witnessRaw, cuts, { missingCell = false } = {}) {
  const input = inspectRegularWireOptimumInputs(raw, witnessRaw);
  if (input.failure) throw new Error(input.failure.condition);
  const { query, witness } = input;
  if (query.automata[0].transitions.length !== 3) throw new Error("three states required in lane zero");
  const { rows, bound, work } = tableFor(query, cuts);
  if (String(bound) !== witness.cost) throw new Error("relaxed languages leave a cost gap");
  if (missingCell) rows[1].shift();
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
      (index < cuts.length ? "rwBranchedStep " + frames[index] + " " + cuts[index] : "rwBranchedEnd " + frames[index])
  ]);
  const shapeChecks = [...frames.entries()].reverse().flatMap(([index, frame]) => {
    const tail = tails[index], stage = stages[index];
    const stagesDecl = "private theorem stageList" + index + " : rwBranchedStages " + frame + " " + tail +
      " = " + list(stages.slice(index)) + " :=";
    const planDecl = "private theorem validPlan" + index + " : rwBranchedPlan " + frame + " " + tail + " = true :=";
    if (index === cuts.length) return [stagesDecl + " rfl", planDecl + " rfl"];
    const cut = cuts[index], next = index + 1;
    return [
      "set_option maxRecDepth 8192 in",
      "private theorem rightFrame" + index + " : rwBranchedLater " + frame + " " + cut + " = " + frames[next] + " := rfl",
      stagesDecl + " by",
      "  change " + stage + " :: rwBranchedStages (rwBranchedLater " + frame + " " + cut + ") " + tails[next] + " = _",
      "  rw [rightFrame" + index + ", stageList" + next + "]",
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
    "private theorem sparseProof : rwPartialCheck rwBranchedDone (rwBranchedStages relaxedGraph " + tails[0] +
      ") (floorLayer0 :: " + pending + ") = true := by",
    "  rw [show rwBranchedStages relaxedGraph " + tails[0] + " = " + list(stages) + " from stageList0]",
    ...stages.map((_, i) => "  refine rw_partial_check_cons _ _ _ _ _ _ floorChecked" + i + " ?_"),
    "  decide +kernel"
  );
  proof.push(
    "  · apply rw_relaxed_languages_lower regularQuery regularWitness.cost",
    "    exact rw_branched_table_lower relaxedGraph " + tails[0] + " (by decide) validPlan0 (by decide) (by decide) (by decide)",
    "      (by unfold RWStartsBefore " + tails[0] + "; decide) floorLayer0 " + pending +
      " sparseProof " + int(witness.cost) + " (by decide)"
  );
  const models = new URL("../../docs/examples/lean-three-route-wire/", import.meta.url);
  const readModel = file => readFileSync(new URL(file, models), "utf8").replace(/\r\n/gu, "\n");
  const files = ["Model.lean", "Regular.lean", "RegularSeries.lean", "RegularMinPlus.lean", "RegularGraph.lean"];
  const base = files.map((file, index) => {
    const source = readModel(file).trimEnd();
    return index === 0 ? source : source.replace(/^import Std\n+/u, "");
  }).join("\n\n");
  const commonModel = base + "\n\n" + readModel("RegularMulti.lean") + "\n\n" + readModel("RegularSparse.lean");
  const common = commonModel.trimEnd() + "\n\n" + trusted.join("\n") + "\n\n";
  const challenge_source = common + statement + "\n  sorry\n";
  const solution_source = common.replace("import Std\n", "import Std\n\nset_option Elab.async false\n") +
    decoded.join("\n") + "\n\n" + statement + "\n" + proof.join("\n").replaceAll("by decide", "by decide +kernel") + "\n";
  return { theorem: "three_wire_sparse_crossing_optimum", work, state_counts: rows.map(layer => layer.length),
    challenge_sha256: hash(challenge_source), solution_sha256: hash(solution_source), challenge_source, solution_source };
}
