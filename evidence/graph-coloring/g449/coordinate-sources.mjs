import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { rupModelSource, sha256 } from "../../../tools/rup-proof.mjs";
import { checkG449 } from "./geometry.mjs";

const [coordinateFile, geometrySources, output] = process.argv.slice(2);
assert.ok(coordinateFile && geometrySources && output, "Expected the G449 file, geometry source directory, and empty output directory");
const original = readFileSync(coordinateFile);
const ascii = original.toString("ascii");
assert.ok(original.equals(Buffer.from(ascii, "ascii")));
const { coordinates, graph } = checkG449(ascii);
const [header, ...lines] = ascii.split("\n");
assert.equal(lines.pop(), "");
assert.equal(lines.length, graph.vertices);
const geometry = JSON.parse(readFileSync(join(geometrySources, "modules.json"), "utf8"));
assert.equal(geometry.target, "graph-coloring/g449-algebraic-unit-distance-graph");

const modules = [];
const components = [];
function save(name, imports, body) {
  const source = imports.map(module => `import ${module}\n`).join("") + body;
  writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
  modules.push({ name, imports, sourceBytes: Buffer.byteLength(source), sha256: sha256(source) });
}

for (const name of ["Model", "Data"]) {
  const source = readFileSync(join(geometrySources, `${name}.lean`));
  const snapshot = geometry.modules.find(module => module.name === name);
  assert.equal(sha256(source), snapshot?.sha256);
  assert.equal(source.length, snapshot.sourceBytes);
  writeFileSync(join(output, `${name}.lean`), source, { flag: "wx" });
  modules.push(snapshot);
}

const list = terms => `[${terms.join(", ")}]`;
const ranges = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
const bytes = text => ranges([...Buffer.from(text, "ascii")], 256).map(list).join(" ++ ");
const normalized = source => source.replaceAll("\r\n", "\n");
const code = name => normalized(readFileSync(new URL(`../../../docs/examples/lean-graph-coloring/${name}.lean`, import.meta.url), "utf8"));
const open = "\nopen TruthHarness.K21\nset_option Elab.async false\nset_option maxRecDepth 32768\n\n";
const den = coordinates.denominator;
save("K21Parser", [], [normalized(rupModelSource()), code("DimacsAscii"), code("DimacsSegments"), code("K21Input")].join("\n\n"));

const organized = ranges(lines, 40).map((section, index) => {
  const start = index * 40;
  const values = section.map((_, i) => `(${list(coordinates.points[start + i])}, ${coordinates.witness[start + i]})`);
  return { section: section.join("\n"), values, bytesName: `coordinateBytes${index}`,
    rowsName: `coordinateRows${index}`, module: `InputPart${index}` };
});
assert.equal([header, ...organized.map(part => part.section)].join("\n") + "\n", ascii);
for (const { section, values, bytesName, rowsName, module } of organized) {
  save(module, ["K21Parser"], open + `noncomputable def ${bytesName} : List Nat := ${bytes(section)}\n` +
    `noncomputable def ${rowsName} : List Row := ${list(values)}\n`);
}
save("RawPoints", ["Data", ...organized.map(part => part.module)], open + `
def coordinateHeader : List Nat := ${bytes(header)}
noncomputable def coordinateBody : List (List Nat) := ${list(organized.map(part => part.bytesName))}
noncomputable def rowParts : List (List Row) := ${list(organized.map(part => part.rowsName))}
noncomputable def decodedRows : List Row := rowParts.flatten
noncomputable def originalCoordinateBytes : List Nat := TruthHarness.Dimacs.joinSegments (coordinateHeader :: coordinateBody)
def frozenPalette : List Nat := ${list(coordinates.witness)}
`);

const claims = organized.map(({ section, bytesName, rowsName }) => `parseRows 5 ${bytesName} = some ${rowsName} ∧
    ${bytesName}.length = ${Buffer.byteLength(section)}`);
for (const [index, claim] of claims.entries()) {
  const name = `Rows${index}`;
  const theorem = `${name}.checked`;
  const reference = `Reference${name}`;
  const signature = `${open}theorem ${theorem} : ${claim} := by\n`;
  save(name, [organized[index].module], signature + "  exact ⟨by rfl, by decide +kernel⟩\n");
  save(reference, [organized[index].module], signature + "  sorry\n");
  components.push({ module: name, reference, theorem });
}

const conclusion = `parseFile 5 originalCoordinateBytes = some (${den}, decodedRows) ∧
    decodedRows.map Prod.fst = originalPoints.map Prod.snd ∧
    decodedRows.map Prod.snd = frozenPalette ∧
    originalPoints.map Prod.fst = List.range ${graph.vertices}`;
const premises = claims.map((_, index) => `part${index}`);
const parameters = claims.map((claim, index) => `    (${premises[index]} : ${claim})`).join("\n");
const closure = `${open}namespace Closing\n\ntheorem checked\n${parameters}\n    : ${conclusion} := by\n`;
const readParts = premises.reduceRight((rest, name) => `.cons ${name}.1 (${rest})`, ".nil");
const lengths = list(["coordinateHeader.length + 1", ...organized.map(({ bytesName }) => `${bytesName}.length + 1`)]);
const end = "\nend Closing\n";
save("Closing", ["RawPoints"], closure + `  refine ⟨?_, by decide +kernel, by decide +kernel, by decide +kernel⟩
  have headerRead : parseHeader coordinateHeader = some (${den}, ${graph.vertices}) := by decide +kernel
  have sizeHeader : coordinateHeader.length = ${Buffer.byteLength(header)} := by decide +kernel
  have body : Segments 5 coordinateBody rowParts := ${readParts}
  have count : decodedRows.length = ${graph.vertices} := by decide +kernel
  have bound : originalCoordinateBytes.length ≤ 4 * 1024 * 1024 := by
    unfold originalCoordinateBytes
    rw [TruthHarness.Dimacs.joinSegments_length]
    change (${lengths} : List Nat).sum ≤ 4 * 1024 * 1024
    rw ${list(["sizeHeader", ...premises.map(name => `${name}.2`)])} <;> decide +kernel
  exact parseFile_joined headerRead body count bound
` + end);
save("ReferenceClosing", ["RawPoints"], closure + "  sorry\n" + end);
const acceptedPieces = components.map(({ theorem }) => theorem).join(" ");
components.push({ module: "Closing", reference: "ReferenceClosing", theorem: "Closing.checked" });
const theorem = "exact_g449_coordinate_bytes";
const claim = `${open}theorem ${theorem} : ${conclusion} := by\n`;
save("challenge", ["RawPoints"], claim + "  sorry\n");
save("solution", ["RawPoints", ...components.map(({ module }) => module)], claim + `  exact Closing.checked ${acceptedPieces}\n`);

const first = organized[0].section;
const altered = first.replace(/^-77 /u, "-76 ");
assert.notEqual(altered, first);
const control = `import InputPart0\n${open}noncomputable def badCoordinates : List Nat := ${bytes(altered)}
theorem changed_coordinate : parseRows 5 badCoordinates = some coordinateRows0 := by decide +kernel\n`;
writeFileSync(join(output, "BridgeBad.lean"), control, { flag: "wx" });
const badCompositionSha256 = sha256(control);
const sourceSha256 = sha256(modules.map(({ name, sha256: hash }) => `${name} ${hash}\n`).join("") +
  `BridgeBad ${badCompositionSha256}\n`);
const proofBytes = modules.filter(({ name }) => !name.startsWith("Reference") && name !== "challenge")
  .reduce((size, module) => size + module.sourceBytes, 0);
const manifest = { target: "graph-coloring/g449-original-coordinate-bytes", sourceSha256, badCompositionSha256,
  modules, components, proofBytes, references: graph.vertices,
  goal: { module: "solution", reference: "challenge", theorem } };
writeFileSync(join(output, "modules.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ vertices: graph.vertices, coordinateBytes: original.length, components: components.length,
  proofBytes, sourceSha256, geometryDataSha256: modules[1].sha256 }));
