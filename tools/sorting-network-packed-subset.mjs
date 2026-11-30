import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sha256 } from "./rup-proof.mjs";
import { prepareSubsetProofParts, subsetOpenings } from "./sorting-network-subset-proof.mjs";

const model = name => readFileSync(new URL("../docs/examples/lean-sorting-network/" + name + ".lean", import.meta.url), "utf8")
  .replaceAll("\r\n", "\n");

export function preparePackedSubsetModules(query, levels, plan) {
  const prefix = query.prefix.length;
  const { wires, slots } = query;
  const boundaries = plan.boundaries[String(prefix)];
  if (!plan.prefixes.includes(prefix) || wires > 16 || !Array.isArray(boundaries) ||
      boundaries.length < 3 || boundaries[0] !== 0 || boundaries.at(-1) !== slots ||
      boundaries.some((bound, i) => !Number.isInteger(bound) || (i > 0 && bound <= boundaries[i - 1]))) {
    throw new Error("Expected an exact partition of the comparator budget on up to 16 wires");
  }
  const { maxLiteralRows, maxDataRows, maxProofRows, denseThrough } = plan;
  if (![maxLiteralRows, maxDataRows, maxProofRows, denseThrough].every(Number.isSafeInteger) ||
      maxLiteralRows < 3 || maxLiteralRows > 63 || maxDataRows < maxLiteralRows || maxProofRows < maxLiteralRows) {
    throw new Error("Invalid packed table partition sizes");
  }
  const parts = prepareSubsetProofParts(query, levels);
  const rows = parts.rows;
  const modules = [];
  const components = [];
  const solutionNames = [];
  function save(name, imports, body) {
    const source = imports.map(module => `import ${module}\n`).join("") + body;
    modules.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source), source });
  }

  save("Model", [], parts.context);
  for (const name of ["PackedTableSyntax", "SuffixCoverage"]) {
    save(name, ["Model"], model(name));
  }

  function makeTree(rows, name) {
    const count = rows.length;
    if (!count) return null;
    const mid = Math.floor(count / 2);
    return { name, count, start: rows[0].index, row: rows[mid],
      left: makeTree(rows.slice(0, mid), name + "L"),
      right: makeTree(rows.slice(mid + 1), name + "H") };
  }

  function packRows(tree, refBits, one = false) {
    let raw = 0n;
    let used = 0n;
    function field(n, bits) {
      assert.ok(Number.isSafeInteger(n) && n >= 0 && n < 2 ** bits, `Value ${n} does not fit in a ${bits}-bit field`);
      raw |= BigInt(n) << used;
      used += BigInt(bits);
    }
    function row({ state, refs }) {
      field(state.length, 5);
      field(refs.length, 7);
      for (const v of state) field(v, wires);
      for (const v of refs) field(v, refBits);
    }
    function visit(node) {
      if (node === null) return;
      row(node.row);
      visit(node.left);
      visit(node.right);
    }
    if (one) row(tree.row);
    else visit(tree);
    return "0x" + raw.toString(16);
  }

  function addData(layer, refBits) {
    const leaf = node => `packedTable% ${wires} ${refBits} ${node.start} ${node.count} ${packRows(node, refBits)}`;
    const declaration = node => {
      const row = `packedRow% ${wires} ${refBits} ${packRows(node, refBits, true)}`;
      return `def ${node.name} : Table := .node ${node.row.index} (${row}) ${node.left.name} ${node.right.name}`;
    };
    function local(node) {
      if (node.count <= maxLiteralRows) return [`def ${node.name} : Table := ${leaf(node)}`];
      return [...local(node.left), ...local(node.right), declaration(node)];
    }
    function split(node) {
      const name = node.name.replace(/^layer/u, "Layer");
      if (node.count <= maxDataRows) {
        save(name, ["PackedTableSyntax"], subsetOpenings + local(node).join("\n") + "\n");
      } else {
        const left = split(node.left);
        const right = split(node.right);
        save(name, [left, right], subsetOpenings + declaration(node) + "\n");
      }
      return name;
    }
    return split(layer);
  }
  const data = rows.map((layer, i) => {
    const tree = makeTree(layer, "layer" + i);
    const refBits = Math.max(1, Math.ceil(Math.log2(rows[i + 1]?.length ?? 1)));
    const module = addData(tree, refBits);
    return { tree, module, refBits };
  });

  function addPairComponent(module, reference, theorem, imports, solution, challenge) {
    save(module, imports, solution);
    save(reference, imports, challenge);
    components.push({ module, reference, theorem });
    solutionNames.push(module);
  }

  function transition(stage, tree, rootChecks, requirements) {
    const here = data[stage], there = data[stage + 1];
    const caseCheck = `tabCheck ${wires} ${there.tree.name} ${tree.name} = true`;
    if (tree.count <= maxProofRows) {
      const id = "Fragment" + stage + tree.name.slice(here.tree.name.length);
      const theorem = id + ".covered";
      const reference = "Reference" + id;
      const begin = `${subsetOpenings}namespace ${id}\n\ntheorem covered : ${caseCheck} := by\n`;
      const end = "\nend " + id + "\n";
      let solution = begin + "  decide +kernel\n" + end;
      if (stage <= denseThrough && tree.count > maxLiteralRows) {
        const local = [];
        function closeSmall(node) {
          const name = "verified_" + node.name;
          const condition = `tabCheck ${wires} ${there.tree.name} ${node.name} = true`;
          if (node.count <= maxLiteralRows) {
            local.push(`private theorem ${name} : ${condition} := by decide +kernel`);
          } else {
            const left = closeSmall(node.left);
            const right = closeSmall(node.right);
            const row = `packedRow% ${wires} ${here.refBits} ${packRows(node, here.refBits, true)}`;
            const individual = `verifiedRow_${node.name}`;
            local.push(`private theorem ${individual} : rowCheck ${wires} ${there.tree.name} (${row}) = true := by decide +kernel`);
            local.push(`private theorem ${name} : ${condition} := by\n  simp only [${node.name}, tabCheck, ${individual}, ${left}, ${right}, Bool.true_and]`);
          }
          return name;
        }
        const rootProof = closeSmall(tree);
        solution = `${subsetOpenings}namespace ${id}\n\n${local.join("\n\n")}\n\ntheorem covered : ${caseCheck} := ${rootProof}\n${end}`;
      }
      addPairComponent(id, reference, theorem, [here.module, there.module], solution, begin + "  sorry\n" + end);
      const param = "h_" + tree.name;
      requirements.push({ param, caseCheck, theorem, id });
      return param;
    }
    const left = transition(stage, tree.left, rootChecks, requirements);
    const right = transition(stage, tree.right, rootChecks, requirements);
    const row = `packedRow% ${wires} ${here.refBits} ${packRows(tree, here.refBits, true)}`;
    const root = "checkedRow_" + tree.name;
    const result = "checked_" + tree.name;
    rootChecks.push({
      fact: `private theorem ${root} : rowCheck ${wires} ${there.tree.name} (${row}) = true := by decide +kernel`,
      piece: `  have ${result} : ${caseCheck} := by\n    simp only [${tree.name}, tabCheck, ${root}, ${left}, ${right}, Bool.true_and]`,
    });
    return result;
  }
  const limits = boundaries;
  const closures = [];
  for (let j = 0; j < limits.length - 1; j += 1) {
    const from = limits[j], to = limits[j + 1];
    const requirements = [];
    const rootChecks = [];
    const checks = [];
    for (let i = from; i < to; i += 1) checks.push(transition(i, data[i].tree, rootChecks, requirements));
    const id = "Segment" + j;
    const span = to - from;
    const segmentType = `SuffixCoverage ${wires} ${span} layer${from} layer${to}`;
    const imports = ["SuffixCoverage", ...data.slice(from, to + 1).map(x => x.module)];
    const proof = `theorem ${id}Coverage\n${requirements.map(r => `    (${r.param} : ${r.caseCheck})`).join("\n")} :
    ${segmentType} := by\n`;
    const table = `def ${id}Levels : List Table := [${data.slice(from + 1, to + 1).map(x => x.tree.name).join(", ")}]\n`;
    const header = `${subsetOpenings}namespace ${id}\n\n${table}\n`;
    const footer = "\nend " + id + "\n";
    const content = `${rootChecks.map(x => x.fact).join("\n\n")}\n\n${proof}${rootChecks.map(x => x.piece).join("\n")}
  have steps : chainCheck ${wires} layer${from} ${id}Levels = true := by
    simp only [${id}Levels, chainCheck, Bool.true_and, ${checks.join(", ")}]
  exact coverage_of_chain layer${from} ${id}Levels steps
`;
    const theorem = `${id}.${id}Coverage`;
    addPairComponent(id, "Reference" + id, theorem, imports, header + content + footer, header + proof + "  sorry\n" + footer);
    closures.push({ id, theorem, segmentType, requirements });
  }

  const finalImports = ["SuffixCoverage", ...limits.map(i => data[i].module)];
  const statement = `theorem close_segments\n${closures.map((c,i)=>`    (c${i} : ${c.segmentType})`).join("\n")} :
    ${parts.goal} := by\n`;
  const term = closures.map((_, i) => "c" + i).reduce((before, next) => `(coverage_append ${before} ${next})`);
  const terminal = `private theorem terminalFails : layer${slots}.states.all (fun state => !passingState ${wires} state) = true := by
  decide +kernel`;
  const close = `${subsetOpenings}${parts.initialChecks}\n\n${terminal}\n\n${statement}
  have initialSubset : ∃ state ∈ layer0.states, SubsetReachability.Subset state (binaryTests.map (runWords claimedPrefix)) :=
    ⟨initial, Table.lookup_mem initial_lookup, contained_sound initial_members⟩
  exact coverage_lower_bound claimedPrefix binaryTests layer0 layer${slots} initialSubset ${term} terminalFails
`;
  addPairComponent("Bridge", "ReferenceBridge", "close_segments", finalImports, close, subsetOpenings + statement + "  sorry\n");
  const goal = `theorem subset_bound :\n    ${parts.goal} := by\n`;
  const argumentsFor = closures.map(c => `    (${c.theorem} ${c.requirements.map(r => r.theorem).join(" ")})`);
  save("solution", solutionNames, subsetOpenings + goal + "  exact close_segments\n" + argumentsFor.join("\n") + "\n");
  save("challenge", ["Model"], subsetOpenings + goal + "  sorry\n");
  const sourceBytes = modules.filter(m => !m.name.startsWith("Reference") && m.name !== "challenge").reduce((acc, m) => acc + m.sourceBytes, 0);
  assert.ok(sourceBytes <= 1048576, "Packed source size " + sourceBytes);
  const manifest = { target: query.key, proofBytes: sourceBytes, references: parts.references,
    dataModules: data.map(x => x.module), components, modules };
  return manifest;
}
