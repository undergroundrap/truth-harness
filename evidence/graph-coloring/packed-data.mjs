import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { checkColoring } from "../../tools/graph-coloring-proof.mjs";
import { rupModelSource, sha256 } from "../../tools/rup-proof.mjs";
import { checkG449 } from "./g449/geometry.mjs";
import { candidate, freezeScope } from "./search-447.mjs";

const read = path => readFileSync(path, "utf8");
export const list = terms => `[${terms.join(", ")}]`;
export const ranges = (xs, size) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) =>
  xs.slice(i * size, (i + 1) * size));
export const open = "\nopen TruthHarness.Coloring\nset_option Elab.async false\nset_option maxRecDepth 32768\n\n";

export function readPackedWitnesses(coordinateFile, scopeFile, witnessFile) {
  const { coordinates, graph } = checkG449(read(coordinateFile));
  const scope = freezeScope(coordinates, graph);
  const { cases, ...descriptor } = scope;
  assert.deepEqual(JSON.parse(read(scopeFile)), descriptor);
  const witnessRaw = read(witnessFile);
  const certificate = JSON.parse(witnessRaw);
  assert.equal(certificate.orderedCasesSha256, scope.orderedCasesSha256);
  assert.equal(certificate.witnesses.length, cases.length);

  const inserted = graph.vertices;
  const vertices = inserted + 1;
  const palette = Array.from({ length: vertices }, () => [0n, 0n, 0n, 0n]);
  const edgeMasks = new Map();
  const projected = [];
  let checkedEdges = 0;
  for (const [index, edit] of cases.entries()) {
    const bit = 1n << BigInt(index);
    const record = certificate.witnesses[index];
    assert.equal(record.index, index);
    assert.match(record.witness, /^[0-3]{447}$/u);
    const instance = candidate(graph, scope, edit);
    const colors = Array.from(record.witness, Number);
    assert.ok(checkColoring(instance, colors));
    const labels = [...instance.originals, inserted];
    for (const [i, label] of labels.entries()) palette[label][colors[i]] |= bit;
    for (const missing of edit.remove) palette[missing][0] |= bit;
    const keys = instance.edges.map(([u, v]) => `${labels[u]},${labels[v]}`);
    projected.push(keys);
    checkedEdges += keys.length;
    for (const key of keys) edgeMasks.set(key, (edgeMasks.get(key) ?? 0n) | bit);
  }
  return { graph, scope, cases, inserted, vertices, palette, edgeMasks, projected, checkedEdges,
    witnessesSha256: sha256(witnessRaw) };
}

export const byEndpoints = (a, b) => a[0] - b[0] || a[1] - b[1];

export function checkProjection(edges, projected) {
  for (const [index, original] of projected.entries()) {
    const bit = 1n << BigInt(index);
    const selected = edges.filter(({ mask }) => (mask & bit) !== 0n)
      .map(({ ends }) => ends).sort(byEndpoints).map(ends => ends.join(","));
    assert.deepEqual(selected, original);
  }
}

export function lookup(values, start = 0, depth = 1) {
  if (values.length === 1) return String(values[0]);
  const split = Math.floor(values.length / 2);
  const gap = "  ".repeat(depth);
  return `if v.val < ${start + split} then\n${gap}  ${lookup(values.slice(0, split), start, depth + 1)}\n` +
    `${gap}else\n${gap}  ${lookup(values.slice(split), start + split, depth + 1)}`;
}

function model(extra) {
  const examples = ["lean-sorting-network/TraceVar", "lean-graph-coloring/ColoringCNF",
    "lean-graph-coloring/PackedColoring", ...extra];
  return [rupModelSource(), ...examples.map(path => read(new URL(`../../docs/examples/${path}.lean`, import.meta.url)))]
    .join("\n\n").replaceAll("\r\n", "\n");
}

export function createPackedModules(output, vertices, palette, extraModel = []) {
  const modules = [];
  const components = [];
  function save(name, imports, body) {
    const source = imports.map(dep => `import ${dep}\n`).join("") + body;
    writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
    modules.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
  }

  function check(name, imports, claim) {
    const theorem = `${name}.checked`;
    const reference = `Reference${name}`;
    const signature = `${open}theorem ${theorem} : ${claim} := by\n`;
    save(name, imports, signature + "  decide +kernel\n");
    save(reference, imports, signature + "  sorry\n");
    components.push({ module: name, reference, theorem });
  }

  save("Model", [], model(extraModel));
  const paletteModules = [0, 1, 2, 3].map(color => {
    const name = `Color${color}`;
    save(name, ["Model"], `${open}noncomputable def bitColors${color} (v : Fin ${vertices}) : Nat :=\n  ` +
      lookup(palette.map(values => values[color])) + "\n");
    return name;
  });
  save("Palette", paletteModules, `${open}noncomputable def bitColors : PackedColors ${vertices} := fun v c =>\n` +
    "  if c = 0 then bitColors0 v else if c = 1 then bitColors1 v else if c = 2 then bitColors2 v else bitColors3 v\n");

  function saveEdgeWords(edges) {
    const words = [...new Set(edges.map(({ mask }) => mask))];
    const ids = new Map(words.map((mask, index) => [mask, `edgeBits${index}`]));
    save("EdgeBits", ["Model"], words.map(mask => `noncomputable def ${ids.get(mask)} : Nat := ${mask}\n`).join(""));
    return ids;
  }

  function finish(theorem, control, checkedEdges) {
    writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
    const badCompositionSha256 = sha256(control);
    const sourceSha256 = sha256(modules.map(({ name, sha256: hash }) => `${name} ${hash}\n`).join("") +
      `BridgeBad ${badCompositionSha256}\n`);
    const proofBytes = modules.filter(({ name }) => !name.startsWith("Reference") && name !== "challenge")
      .reduce((total, module) => total + module.sourceBytes, 0);
    assert.ok(proofBytes <= 1024 * 1024);
    const manifest = { target: "graph-coloring-neighborhood/g449-672-edits", sourceSha256, badCompositionSha256,
      modules, components, proofBytes, references: checkedEdges,
      goal: { module: "solution", reference: "challenge", theorem } };
    writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    return { sourceSha256, proofBytes };
  }

  return { components, save, check, saveEdgeWords, finish };
}
