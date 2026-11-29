import { parseDimacs, parseRupLrat } from "./rup-proof.mjs";

const list = values => `[${values.join(", ")}]`;
const clauseTerm = clause => list(clause.map(lit => `(${Math.abs(lit) - 1}, ${lit > 0})`));
function chunks(values, size) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size));
}

export function compileBatchedRup(dimacs, lrat) {
  const cnf = parseDimacs(dimacs);
  const steps = parseRupLrat(lrat, cnf);
  const clauseWindow = 48;
  const hintWindow = 12;
  const inputChunks = chunks(cnf.formula, clauseWindow);
  const hintChunks = chunks(steps.map(step => step.hints), hintWindow);
  const data = cnf.formula.concat(steps.map(step => step.clause));
  const width = Math.max(1, Math.ceil(Math.log2(data.length)));
  const definitions = [];

  function tree(first, height, named) {
    if (first >= data.length) return ".empty";
    if (height === 0) return `.entry ${first} ${clauseTerm(data[first])}`;
    const split = first + 2 ** (height - 1);
    const childrenAreNamed = named && height > 5;
    const left = tree(first, height - 1, childrenAreNamed);
    const right = tree(split, height - 1, childrenAreNamed);
    const term = `.fork (${left}) (${right})`;
    if (!named) return term;
    const name = `table${definitions.length}`;
    definitions.push(`def ${name} : ClauseTable := ${term}`);
    return name;
  }

  const root = tree(0, width, true);
  const inputNames = inputChunks.map((_, i) => `formPart${i}`);
  const inputDefinitions = inputChunks.map((chunk, i) => `def ${inputNames[i]} : Formula := ${list(chunk.map(clauseTerm))}`);
  const formulaSource = `${inputDefinitions.join("\n")}
def inputParts : List Formula := ${list(inputNames)}
def claimedFormula : Formula := inputParts.flatten
`;
  const hintDefinitions = hintChunks.map((chunk, i) => `def hintPart${i} : HintBlock := ${list(chunk.map(list))}`);
  const inputProofs = inputNames.map((name, i) =>
    `private theorem base${i} : liveTable.baseRange ${width} ${i * clauseWindow} ${name} = true := by decide +kernel`);
  const hintProofs = hintChunks.map((_, i) =>
    `private theorem verify${i} : liveTable.hintRange ${width} ${cnf.formula.length + i * hintWindow} hintPart${i} = true := by decide +kernel`);
  const facts = [];
  let prior = "start";
  let member = "List.mem_cons_self ..";
  for (const [i, chunk] of inputChunks.entries()) {
    const after = i * clauseWindow + chunk.length;
    const next = `input${i}`;
    facts.push(`  have ${next} : Earlier a liveTable ${width} ${after} :=
    ClauseTable.baseRange_holds base${i} (holdsPart sat (${member})) ${prior}`);
    prior = next;
    member = `List.mem_cons_of_mem _ (${member})`;
  }
  for (const [i, chunk] of hintChunks.entries()) {
    const after = cnf.formula.length + i * hintWindow + chunk.length;
    const next = `derived${i}`;
    facts.push(`  have ${next} : Earlier a liveTable ${width} ${after} :=
    ClauseTable.hintRange_holds verify${i} ${prior}`);
    prior = next;
  }
  const proofSource = `
${definitions.join("\n")}
def liveTable : ClauseTable := ${root}
${hintDefinitions.join("\n")}
${inputProofs.join("\n")}
${hintProofs.join("\n")}
private theorem finalIsEmpty : liveTable.get ${data.length - 1} ${width} = some [] := by decide +kernel
private theorem rawUnsat : Formula.Unsat claimedFormula := by
  intro a sat
  have start : Earlier a liveTable ${width} 0 := fun id early => False.elim (Nat.not_lt_zero id early)
${facts.join("\n")}
  exact emptyChecked ${prior} (by decide) finalIsEmpty

`;
  return {
    formulaSource, proofSource,
    inputClauses: cnf.formula.length, additions: steps.length,
    baseWindows: inputChunks.length, proofWindows: hintChunks.length
  };
}