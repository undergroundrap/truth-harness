import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseRupLrat, sha256 } from "./rup-proof.mjs";
import { normalizedFormulaGroups, normalizedFormulaModel, normalizedOpenings } from "./sorting-network-cnf-bundle.mjs";

const example = name => readFileSync(new URL(`../docs/examples/lean-sorting-network/${name}.lean`, import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");
const formulaLiteralLimit = 512;

export function prepareNormalizedRupBundle(query, raw, trace, frozen) {
  if (!Number.isSafeInteger(frozen.maxClauseHeight) || frozen.maxClauseHeight < 1 || frozen.maxClauseHeight > 8 ||
      !Number.isSafeInteger(frozen.hintWidth) || frozen.hintWidth < 1 || frozen.hintWidth > 32 ||
      !Number.isSafeInteger(frozen.hintWindowsPerProof) || frozen.hintWindowsPerProof < 1) {
    throw new Error("Invalid packed RUP window sizes");
  }
  const splitSizes = Object.values(frozen.pieceSplits ?? {});
  const windowSizes = Object.values(frozen.windowOverrides ?? {});
  if (splitSizes.some(n => !Number.isSafeInteger(n) || n < 1) ||
      windowSizes.some(n => !Number.isSafeInteger(n) || n < 1 || n > 32)) {
    throw new Error("Invalid RUP partition override");
  }
  let control;
  const { groups: inputGroups, formula, variableCount, width, expected } = normalizedFormulaGroups(query, raw);
  const splitGroups = new Set(frozen.baseSplitGroups ?? []);
  for (const i of splitGroups) {
    assert.ok(Number.isInteger(i) && i >= 0 && i < inputGroups.length && inputGroups[i].count > formulaLiteralLimit,
      "Invalid base-range partition group");
  }
  const cnf = { formula, variableCount };
  const { wires, slots } = query;
  const parsed = parseRupLrat(trace, cnf);
  const data = cnf.formula.slice();
  const initial = data.length;
  const predecessors = new Set([initial + parsed.length - 1]);
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    if (predecessors.has(initial + i)) for (const ref of parsed[i].hints) predecessors.add(ref);
  }

  const index = new Map(cnf.formula.map((_, i) => [i, i]));
  const hints = [];
  for (const [oldStep, step] of parsed.entries()) {
    if (!predecessors.has(initial + oldStep)) continue;
    index.set(initial + oldStep, data.length);
    data.push(step.clause);
    hints.push(step.hints.map(ref => {
      assert.ok(index.has(ref), "Trimmed trace lost a predecessor");
      return index.get(ref);
    }));
  }
  assert.equal(data.at(-1).length, 0);
  const idxBits = Math.ceil(Math.log2(data.length));
  const litBits = Math.ceil(Math.log2(2 * cnf.variableCount));

  function pack(values, widths) {
    let raw = 0n;
    let shift = 0n;
    for (const [i, value] of values.entries()) {
      const bits = widths[i];
      assert.ok(Number.isSafeInteger(value) && value >= 0 && value < 2 ** bits);
      raw |= BigInt(value) << shift;
      shift += BigInt(bits);
    }
    const digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let encoded = "";
    do {
      encoded = digits[Number(raw & 63n)] + encoded;
      raw >>= 6n;
    } while (raw !== 0n);
    return JSON.stringify(encoded);
  }
  function packedGroups(rows, sizeBits, wordBits, convert = value => value) {
    const words = [];
    const widths = [];
    for (const row of rows) {
      words.push(row.length);
      widths.push(sizeBits);
      for (const value of row) {
        words.push(convert(value));
        widths.push(wordBits);
      }
    }
    return pack(words, widths);
  }
  const clauseData = rows => packedGroups(rows, 12, litBits, literal => 2 * (Math.abs(literal) - 1) + Number(literal > 0));
  const hintData = rows => packedGroups(rows, 12, idxBits);
  const formulaLiteral = rows => `rupFormula% ${litBits} ${rows.length} ${clauseData(rows)}`;
  function packedFormula(rows) {
    // Match the Lean macro's per-literal clause limit.
    if (rows.length <= formulaLiteralLimit) return formulaLiteral(rows);
    const blocks = [];
    for (let first = 0; first < rows.length; first += formulaLiteralLimit) {
      blocks.push(`(${formulaLiteral(rows.slice(first, first + formulaLiteralLimit))})`);
    }
    return blocks.join(" ++ ");
  }
  const list = values => `[${values.join(", ")}]`;
  const open = normalizedOpenings;
  const modules = [];
  const components = [];
  function save(name, imports, body) {
    const source = imports.map(module => `import ${module}\n`).join("") + body;
    const sourceBytes = Buffer.byteLength(source);
    const hash = sha256(source);
    modules.push({ name, imports, sourceBytes, sha256: hash, source });
  }
  function component(module, rootName, imports, types, proof) {
    const reference = "Reference" + module;
    const theorem = module + "." + rootName;
    const prefix = `${open}namespace ${module}\n\n`;
    const suffix = "\nend " + module + "\n";
    save(module, imports, prefix + proof + suffix);
    save(reference, imports, prefix + types + "\n  sorry\n" + suffix);
    components.push({ module, reference, theorem });
    return theorem;
  }

  save("Model", [], normalizedFormulaModel(query));
  save("RupModel", ["Model"], "\n" + ["RupIndexed", "RupBatch"].map(example).join("\n\n"));
  if (splitGroups.size > 0) save("BaseRangeAppend", ["RupModel"], example("BaseRangeAppend"));
  save("PackedRupSyntax", ["RupModel"], example("PackedRupSyntax"));

  const groups = inputGroups.map(({ name, module, first, count: length, expected, clauses: rows }, i) => {
    const parts = [];
    for (let offset = 0; splitGroups.has(i) && offset < rows.length; offset += formulaLiteralLimit) {
      const clauses = rows.slice(offset, offset + formulaLiteralLimit);
      const alias = name + "Part" + parts.length;
      parts.push({ alias, first: first + offset, length: clauses.length, literal: formulaLiteral(clauses) });
    }
    const declarations = parts.map(p => `def ${p.alias} : Formula := (${p.literal})\n`).join("");
    const group = parts.length > 0 ? parts.map(p => p.alias).join(" ++ ") : packedFormula(rows);
    save(module, ["PackedRupSyntax"], `${open}${declarations}def ${name} : Formula := ${group}\n`);
    const clauseType = `theorem agrees : ${name} = ${expected} := by`;
    const equality = component("Bind" + i, "agrees", [module], clauseType, clauseType + "\n  decide +kernel\n");
    return { name, module, first, length, expected, equality, parts };
  });
  save("InputFormula", groups.map(g => g.module), `${open}def inputBlocks : List Formula := ${list(groups.map(g => g.name))}
def claimedFormula : Formula := inputBlocks.flatten
`);

  const bvars = groups.map((g, i) => `    (b${i} : ${g.name} = ${g.expected})`);
  const bnd = `theorem bind_cnf\n${bvars.join("\n")} : claimedFormula = ${expected} := by`;
  const bindProof = `${bnd}
  rw [← flatten_formulaGroups]
  change claimedFormula = (${list(groups.map(g => g.expected))} : List Formula).flatten
  unfold claimedFormula inputBlocks
  rw ${list(groups.map((_, i) => "b" + i))}
`;
  const bindCnf = component("BindCnf", "bind_cnf", ["InputFormula"], bnd, bindProof);

  function makeTree(start, height) {
    const count = Math.min(2 ** height, data.length - start);
    if (count <= 0) return { modules: [], value: ".empty" };
    const id = "ClauseNode" + height + "At" + start;
    const body = (...p) => `${open}def ${id.toLowerCase()} : ClauseTable := ${p.join("")}\n`;
    if (height <= frozen.maxClauseHeight) {
      save(id, ["PackedRupSyntax"], body(`rupTable% ${litBits} ${start} ${height} ${count} ${clauseData(data.slice(start, start + count))}`));
    } else {
      const left = makeTree(start, height - 1);
      const right = makeTree(start + 2 ** (height - 1), height - 1);
      save(id, [...left.modules, ...right.modules], body(`.fork (${left.value}) (${right.value})`));
    }
    return { value: id.toLowerCase(), modules: [id] };
  }
  const tree = makeTree(0, idxBits);
  save("Live", tree.modules, `${open}def liveTable : ClauseTable := ${tree.value}\n`);

  const rangeChecks = groups.map((g, i) => {
    const check = `liveTable.baseRange ${idxBits} ${g.first} ${g.name} = true`;
    const statement = `theorem validates : ${check} := by`;
    const module = "Base" + i;
    if (g.parts.length === 0) {
      const root = component(module, "validates", ["Live", g.module], statement, statement + "\n  decide +kernel\n");
      return { check, root };
    }
    const parts = g.parts.map(({ alias, first, length }, i) => {
      const check = `liveTable.baseRange ${idxBits} ${first} ${alias} = true`;
      const claim = `theorem validates : ${check} := by`;
      const root = component(module + "Part" + i, "validates", ["Live", g.module], claim, claim + "\n  decide +kernel\n");
      return { alias, first, length, check, root };
    });
    const premises = parts.map((part, i) => `    (h${i} : ${part.check})`).join("\n");
    const target = `theorem validates\n${premises} : ${check} := by`;
    const lengths = parts.slice(0, -1).map(({ alias, length }, i) =>
      `private theorem length${i} : ${alias}.length = ${length} := by decide +kernel\n`).join("");
    const aliases = parts.map(part => part.alias);
    const joins = [];
    for (let k = parts.length - 2; k >= 0; k--) {
      const { first, alias } = parts[k];
      const next = parts[k + 1].first;
      const after = k === parts.length - 2 ? "h" + (k + 1) : "whole" + (k + 1);
      joins.push(`  have whole${k} : liveTable.baseRange ${idxBits} ${first} (${aliases.slice(k).join(" ++ ")}) = true :=\n` +
        `    @ClauseTable.baseRange_append_at liveTable ${idxBits} ${first} ${next} ${alias} ` +
        `(${aliases.slice(k + 1).join(" ++ ")}) h${k} (by rw [length${k}]) ${after}\n`);
    }
    const proof = lengths + "\n" + target + "\n" + joins.join("") + "  exact whole0\n";
    const root = component(module, "validates", ["Live", g.module, "BaseRangeAppend"], target, proof);
    return { check, root: `(${root} ${parts.map(p => p.root).join(" ")})` };
  });
  const prior = ["  intro a sat", "  have start : Earlier a liveTable " + idxBits + " 0 := fun id early => False.elim (Nat.not_lt_zero id early)"];
  let member = "List.mem_cons_self ..";
  for (const [i, g] of groups.entries()) {
    const last = i === 0 ? "start" : "p" + (i - 1);
    prior.push(`  have p${i} : Earlier a liveTable ${idxBits} ${g.first + g.length} :=
    ClauseTable.baseRange_holds h${i} (holdsPart sat (${member})) ${last}`);
    member = `List.mem_cons_of_mem _ (${member})`;
  }
  const baseStatement = `theorem base_truth\n${rangeChecks.map((c,i)=>`    (h${i} : ${c.check})`).join("\n")} :
    ∀ a : Nat → Bool, Formula.Holds a claimedFormula → Earlier a liveTable ${idxBits} ${initial} := by`;
  const baseClosure = component("BaseTruth", "base_truth", ["InputFormula","Live"], baseStatement,
    baseStatement + "\n" + prior.join("\n") + `\n  exact p${groups.length-1}\n`);

  const hintPieces = [];
  const stepsPerPiece = frozen.hintWidth * frozen.hintWindowsPerProof;
  for (let groupStart = 0; groupStart < hints.length; groupStart += stepsPerPiece) {
    const group = groupStart / stepsPerPiece;
    const groupEnd = Math.min(hints.length, groupStart + stepsPerPiece);
    const partitions = frozen.pieceSplits?.[String(group)] ?? 1;
    const span = Math.ceil((groupEnd - groupStart) / partitions);
    for (let first = groupStart, part = 0; first < groupEnd; first += span, part += 1) {
      const before = initial + first;
      const hintRows = hints.slice(first, Math.min(groupEnd, first + span));
      const after = before + hintRows.length;
      const key = "Hints" + group + (partitions === 1 ? "" : "Part" + part);
      const stepWidth = frozen.windowOverrides?.[String(group)] ?? frozen.hintWidth;

      const hypothesis = `∀ a : Nat → Bool, Earlier a liveTable ${idxBits} ${before} → Earlier a liveTable ${idxBits} ${after}`;
      const goal = `theorem validates : ${hypothesis} := by`;
      const locals = [];
      const proof = ["  intro a prior"];
      for (let i = 0; i < hintRows.length; i += stepWidth) {
        const row = hintRows.slice(i, i + stepWidth);
        const id = i / stepWidth;
        const current = before + i;
        locals.push(`def window${id} : HintBlock := rupHints% ${idxBits} ${row.length} ${hintData(row)}`,
          `private theorem check${id} : liveTable.hintRange ${idxBits} ${current} window${id} = true := by decide +kernel`);
        const priorFact = id === 0 ? "prior" : "after" + (id - 1);
        proof.push(`  have after${id} : Earlier a liveTable ${idxBits} ${current + row.length} := ClauseTable.hintRange_holds check${id} ${priorFact}`);
      }
      proof.push(`  exact after${Math.ceil(hintRows.length / stepWidth) - 1}`);
      const root = component(key, "validates", ["Live", "PackedRupSyntax"], goal,
        locals.join("\n") + "\n\n" + goal + "\n" + proof.join("\n") + "\n");
      hintPieces.push({ root, hypothesis, after });
      if (first === 0) {
        const invalid = hintRows.slice(0, stepWidth).map(row => row.slice());
        invalid[0][0] = before;
        save("BadHintInput", ["Live", "PackedRupSyntax"], `${open}def badHintWindow : HintBlock := rupHints% ${idxBits} ${invalid.length} ${hintData(invalid)}\n`);
        control = `import BadHintInput\n${open}theorem impossible : liveTable.hintRange ${idxBits} ${before} badHintWindow = true := by decide +kernel\n`;
      }
    }
  }
  const rupStatement = `theorem trace_contradiction\n${hintPieces.map((p,i)=>`    (h${i} : ${p.hypothesis})`).join("\n")} :
    ∀ a : Nat → Bool, Earlier a liveTable ${idxBits} ${initial} → False := by`;
  const ending = [rupStatement, "  intro a prior"];
  for (const [i, piece] of hintPieces.entries()) {
    ending.push(`  have through${i} : Earlier a liveTable ${idxBits} ${piece.after} := h${i} a ${i === 0 ? "prior" : "through" + (i - 1)}`);
  }
  ending.push(`  exact emptyChecked through${hintPieces.length-1} (by decide) finalEmpty`);
  const rupClosure = component("TraceTruth", "trace_contradiction", ["Live"], rupStatement,
    `private theorem finalEmpty : liveTable.get ${data.length-1} ${idxBits} = some [] := by decide +kernel\n\n` +
    ending.join("\n") + "\n");

  const theorem = frozen.theorem ?? "raw_five_lower_bound";
  const bound = `claimedFormula = ${expected} ∧
    (∀ tail : Network ${wires}, tail.length ≤ ${slots} → ¬Sorts Nat.le (claimedPrefix ++ tail))`;
  const separateClosing = splitGroups.size > 0;
  const closurePremises = separateClosing ? `    (unsat : Formula.Unsat claimedFormula)` :
    `    (base : ∀ a : Nat → Bool, Formula.Holds a claimedFormula → Earlier a liveTable ${idxBits} ${initial})
    (falsity : ∀ a : Nat → Bool, Earlier a liveTable ${idxBits} ${initial} → False)`;
  const closing = `theorem finish
    (cnfEq : claimedFormula = ${expected})
${closurePremises} :
    ${bound} := by`;
  const unsat = "  have unsat : Formula.Unsat claimedFormula := fun a holds => falsity a (base a holds)\n";
  const bridge = component("Bridge", "finish", separateClosing ? ["InputFormula"] : ["InputFormula", "Live"],
    closing, closing + "\n" + (separateClosing ? "" : unsat) +
    `  exact ⟨cnfEq, normalized_bound claimedPrefix ${slots} binaryTests ${width} (cnfEq ▸ unsat)⟩\n`);
  const claim = `${open}theorem ${theorem} : ${bound} := by\n`;
  save("challenge", ["InputFormula"], claim + "  sorry\n");
  const finalModules = [...components.map(c=>c.module)];
  const literalFormula = `(${bindCnf} ${groups.map(g => g.equality).join(" ")})`;
  const baseArgument = `(${baseClosure} ${rangeChecks.map(c => c.root).join(" ")})`;
  const traceArgument = `(${rupClosure} ${hintPieces.map(p => p.root).join(" ")})`;
  const closingArguments = separateClosing ?
    `    (fun a holds => ${traceArgument} a (${baseArgument} a holds))\n` :
    `    ${baseArgument}\n    ${traceArgument}\n`;
  save("solution", finalModules, claim + `  exact ${bridge}\n    ${literalFormula}\n` + closingArguments);
  const sourceBytes = modules.filter(m=>!m.name.startsWith("Reference")&&m.name!=="challenge").reduce((a,m)=>a+m.sourceBytes,0);
  const manifest = { target: frozen.target, inputClauses: initial, variables: cnf.variableCount, originalSteps: parsed.length,
    retainedSteps: hints.length, retainedHints: hints.reduce((n,row)=>n+row.length,0), proofBytes: sourceBytes,
    dimacsSha256: sha256(raw), lratSha256: sha256(trace), modules, components, goal: {module:"solution",reference:"challenge",theorem} };
  assert.ok(sourceBytes <= 1048576, "Packed RUP exceeds source cap: " + sourceBytes);
  return { ...manifest, control };
}
