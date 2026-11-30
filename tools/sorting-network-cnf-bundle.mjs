import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDimacs, sha256 } from "./rup-proof.mjs";
import { validateSatQuery } from "./sorting-network-sat.mjs";
import { normalized } from "./sorting-network-sat-pruning.mjs";
import * as frame from "./sorting-network-sat-frame.mjs";

export const normalizedOpenings = `
open TruthHarness.Rup TruthHarness.Sorting TruthHarness.Sorting.Trace
set_option Elab.async false
set_option maxRecDepth 32768

`;
const list = values => `[${values.join(", ")}]`;
const readModel = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");

export function normalizedFormulaModel(query) {
  validateSatQuery(query);
  const { wires, tests = [], prefix } = query;
  const models = ["Rup", "Network", "OneStep", "PackedConstruction", "TraceVar", "TraceStep", "GateCnf", "TraceCNF",
    "SparseNumbering", "SparseCNF", "EndGame", "Normalization", "NormalizedCNF"];
  const math = models.map(readModel).join("\n\n");
  const bindings = ["FormulaBlocks", "FormulaSampleChunks"].map(readModel).join("\n");
  const declarations = `def claimedPrefix : Network ${wires} := ${list(prefix.map(([a, b]) => `⟨${a}, ${b}, by decide⟩`))}
def binaryTests : List Nat := ${list(tests)}
`;
  return math + "\n\n" + bindings + normalizedOpenings + declarations;
}

export function normalizedFormulaGroups(query, dimacs) {
  validateSatQuery(query);
  const { wires, slots, tests = [] } = query;
  const { formula, variableCount } = parseDimacs(dimacs);
  const dimensions = normalized.dimensions(wires, slots, tests);
  assert.equal(variableCount, dimensions.vars);
  assert.equal(formula.length, dimensions.clauses);
  const actionCount = 1 + wires * (wires - 1) / 2;
  const width = Math.ceil(Math.log2(actionCount));
  const last = normalized.dimensions(wires, 1, []).clauses - frame.dimensions(wires, 1, []).clauses;
  const pair = normalized.dimensions(wires, 2, []).clauses - frame.dimensions(wires, 2, []).clauses - last;
  const args = `${wires} ${slots} binaryTests`;
  const fin = n => `⟨${n}, by decide⟩`;
  const specs = [];
  for (let t = 0; t < slots; t++) specs.push([1 + actionCount * width, `selectorBlock ${args} ${width} ${fin(t)}`]);
  for (let t = 0; t < tests.length; t++) {
    specs.push([2 * wires - 1 + slots * (2 * wires + 6 * (actionCount - 1)),
      `sampleGroup claimedPrefix ${slots} binaryTests ${fin(t)}`]);
  }
  for (let t = 0; t < slots; t++) specs.push([t + 1 === slots ? last : pair, `normalizedAt ${args} ${fin(t)}`]);
  let offset = 0;
  const groups = specs.map(([count, expected], i) => {
    const first = offset;
    offset += count;
    return { module: "Group" + i, name: "rawGroup" + i, first, count, expected, clauses: formula.slice(first, offset) };
  });
  assert.equal(offset, formula.length);
  return { groups, width, variableCount, formula, expected: `normalizedFormula claimedPrefix ${slots} binaryTests ${width}` };
}

export function prepareNormalizedFormulaBundle(query, dimacs) {
  const { groups, formula, variableCount, expected } = normalizedFormulaGroups(query, dimacs);
  const { slots } = query;
  const modules = [];
  const components = [];
  const open = normalizedOpenings;
  let control;
  function save(name, imports, body) {
    const source = imports.map(dep => `import ${dep}\n`).join("") + body;
    modules.push({ name, imports, source, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
  }
  save("Model", [], normalizedFormulaModel(query));
  const rawList = values => list(values.map(clause => list(clause.map(x => `(${Math.abs(x) - 1}, ${x > 0})`))));
  for (const [i, g] of groups.entries()) {
    save(g.module, ["Model"], open + `def ${g.name} : Formula := ${rawList(g.clauses)}\n`);
    const module = "Bind" + i;
    const reference = "Reference" + module;
    const theorem = `${module}.agrees`;
    const header = `${open}namespace ${module}\n\ntheorem agrees : ${g.name} = ${g.expected} := by\n`;
    const footer = `\nend ${module}\n`;
    save(module, [g.module], header + "  decide +kernel\n" + footer);
    save(reference, [g.module], header + "  sorry\n" + footer);
    components.push({ module, reference, theorem });
    if (i === slots) {
      const wrong = g.clauses.map(clause => clause.slice());
      assert.equal(wrong[0].length, 1);
      wrong[0][0] *= -1;
      const check = open + `def corruptGroup : Formula := ${rawList(wrong)}\n` +
        `theorem wrongGroup : corruptGroup = ${g.expected} := by decide +kernel\n`;
      control = "import Model\n" + check;
    }
  }
  const rawGroups = `def claimedFormula : Formula := (${list(groups.map(g => g.name))} : List Formula).flatten\n`;
  save("Formula", groups.map(g => g.module), open + rawGroups);
  const claim = `${open}theorem exact_formula : claimedFormula = ${expected} := by\n`;
  save("challenge", ["Formula"], claim + "  sorry\n");
  save("solution", ["Formula", ...components.map(c => c.module)], claim +
    `  rw [← flatten_formulaGroups]\n  change claimedFormula = (${list(groups.map(g => g.expected))} : List Formula).flatten\n` +
    `  unfold claimedFormula\n  rw ${list(components.map(c => c.theorem))}\n`);
  const proofBytes = modules.filter(m => !m.name.startsWith("Reference") && m.name !== "challenge")
    .reduce((count, m) => count + m.sourceBytes, 0);
  assert.ok(proofBytes <= 1048576, "Exact formula package exceeds the original 1 MiB source limit");
  return { dimacsSha256: sha256(dimacs), inputClauses: formula.length, variableCount, proofBytes, control, modules, components,
    goal: { module: "solution", reference: "challenge", theorem: "exact_formula" } };
}
