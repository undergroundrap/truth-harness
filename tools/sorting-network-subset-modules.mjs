import { prepareSubsetProofParts, subsetOpenings } from "./sorting-network-subset-proof.mjs";

export function prepareSubsetModules(query, levels, { maxRows = 403, badComposition = false } = {}) {
  if (!Number.isSafeInteger(maxRows) || maxRows < 8 || query.slots < 2) {
    throw new Error("Expected a certificate with at least two layers and a module limit of eight rows or more");
  }
  const parts = prepareSubsetProofParts(query, levels);
  const { wires, context, goal, layers, levelList, initialChecks, terminalCheck, application, references, layerSizes } = parts;
  const modules = [];
  function save(name, imports, body) {
    const source = imports.map(module => `import ${module}\n`).join("") + body;
    modules.push({ name, imports, source });
  }
  save("Model", [], context);
  const layerNames = layers.map((_, i) => "Layer" + i);
  for (const [i, name] of layerNames.entries()) {
    save(name, ["Model"], subsetOpenings + layers[i].declarations.join("\n") + "\n");
  }
  save("Layers", layerNames, subsetOpenings + levelList);

  const components = [];
  const topChecks = [];
  function splitProof(stage, tree) {
    const next = layers[stage + 1].name;
    const { name, count } = tree;
    const check = `tabCheck ${wires} ${next} ${name} = true`;
    if (count <= maxRows) {
      const module = "Fragment" + components.length;
      const theorem = module + ".subset_fragment";
      const reference = "Reference" + module;
      const imports = [layerNames[stage], layerNames[stage + 1]];
      const statement = `theorem subset_fragment : ${check}`;
      const begin = `${subsetOpenings}namespace ${module}\n\n`;
      const end = `\n\nend ${module}\n`;
      save(module, imports, `${begin}${tree.checks.join("\n\n")}\n\n${statement} := checked_${name}${end}`);
      save(reference, imports, `${begin}${statement} := by\n  sorry${end}`);
      const argument = "h_" + name;
      components.push({ module, theorem, reference, argument, check });
      return argument;
    }
    const left = splitProof(stage, tree.left);
    const right = splitProof(stage, tree.right);
    topChecks.push({
      check: tree.rootCheck,
      apply: `  have checked_${name} : ${check} := by\n    simp only [${name}, tabCheck, checked_row_${name}, ${left}, ${right}, Bool.true_and]`,
    });
    return "checked_" + name;
  }

  const premises = layers.slice(0, -1).map((layer, i) => splitProof(i, layer));
  if (badComposition) premises[0] = premises[1];
  const bridge = `theorem subset_composed\n${components.map(c => `    (${c.argument} : ${c.check})`).join("\n")} :\n    ${goal}`;
  save("ReferenceBridge", ["Layers"], subsetOpenings + bridge + " := by\n  sorry\n");
  save("Bridge", ["Layers"], `${subsetOpenings}${initialChecks}\n\n${terminalCheck}\n\n${topChecks.map(x => x.check).join("\n\n")}\n\n${bridge} := by
  intro tail within
${topChecks.map(x => x.apply).join("\n")}
  have closed : chainCheck ${wires} layer0 levels = true := by
    simp only [levels, chainCheck, Bool.true_and, ${premises.join(", ")}]
${application}`);
  const conclusion = `theorem subset_bound :\n    ${goal}`;
  save("challenge", ["Model"], subsetOpenings + conclusion + " := by\n  sorry\n");
  save("solution", ["Bridge", ...components.map(c => c.module)],
    `${subsetOpenings}${conclusion} :=\n  subset_composed ${components.map(c => c.theorem).join(" ")}\n`);
  const proofBytes = modules.filter(m => !m.name.startsWith("Reference") && m.name !== "challenge")
    .reduce((total, m) => total + Buffer.byteLength(m.source), 0);
  if (proofBytes > 1048576) throw new Error("Partitioned solution exceeds the original source limit");
  const bridgeComponent = { module: "Bridge", theorem: "subset_composed", reference: "ReferenceBridge" };
  return { modules, components: [...components, bridgeComponent], proofBytes, references, layerSizes };
}
