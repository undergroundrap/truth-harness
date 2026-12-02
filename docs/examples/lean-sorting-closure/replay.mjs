import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const models = join(root, "../lean-sorting-network");
const work = mkdtempSync("/tmp/sorting-closure-");
const encode = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const fail = reason => { throw new Error(reason); };
const check = (ok, reason) => { if (!ok) fail(reason); };
const base = "6eaf3855045a94c4fa46b772882fc4bcc1fb02a1";
const tree = "da2db108afd5ece0e23230be7ee1bcdbf9dd2429";
const layerName = d => "layer-" + String(d).padStart(2, "0") + ".bin";
const encoding = "strictly increasing unsigned little-endian output masks";
const four = {
  wires: 4, budget: 4, upper: 5, counts: [1, 6, 17, 32, 40],
  scope: "cca92010af8431768d1a14ccb76a83cf61d8ab56759f2347a7e8d2057448e1e2",
  cert: "6f457a44cf163668d99f7cedc5358ad96cc0f748c6511f34020f0703a31d7f7f",
  leanSource: "592fc493a6090d4a271e3325afd738490b79408eb60908cb99cf6d1dd8d9f701",
};

function same(a, b) {
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return a === b;
  }
  const keys = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}

function readPacket(dir, expected) {
  const scopeBytes = readFileSync(join(dir, "scope.json"));
  const certBytes = readFileSync(join(dir, "certificate.json"));
  const scope = JSON.parse(scopeBytes);
  const cert = JSON.parse(certBytes);
  const { wires, budget, upper } = expected;
  const width = (2 ** wires) / 8;
  const cost = { metric: "total-comparator-count", lowerBudget: budget, upperCost: upper };
  const pairs = [];
  for (let lo = 0; lo < wires; lo++) {
    for (let hi = lo + 1; hi < wires; hi++) pairs.push([lo, hi]);
  }
  check(same(scope.eligibility, { lowerBudget: budget, upperCost: upper }),
    "SCOPE_BUDGET expected " + budget + ", received " + scope.eligibility?.lowerBudget);
  check(digest(scopeBytes) === expected.scope, "SCOPE_SHA256");
  check(digest(certBytes) === expected.cert, "CERTIFICATE_SHA256");
  check(same(scope, {
    format: "truth-harness.bounded-coverage-scope.v1",
    study: "sorting-network-output-set-closure-v1",
    cost,
    eligibility: { lowerBudget: budget, upperCost: upper },
    grammar: { wires, comparators: pairs,
      sequence: "ordered compare-exchanges; repeated pairs allowed", symmetry: "none" },
    pins: { layerEncoding: encoding, stateBytes: width },
    semantics: {
      compareExchange: "min on lower-index wire; max on higher-index wire",
      initial: "all words before any exchange", inputs: "all binary words",
      layer: "exact distinct output sets after the given depth", sort: "nondecreasing wire order",
      state: "mask bit x is set iff binary word x can be output", wireBit: "wire i is bit i of the word",
    },
  }), "SCOPE_SEMANTICS");
  check(cert.format === "truth-harness.bounded-coverage-certificate.v1" &&
    same(cert.cost, cost) && cert.scopeSha256 === expected.scope &&
    cert.rows.length === budget + 2 && cert.rows[0].id === "upper" &&
    same(cert.rows[0].term, { cost: upper, wireCount: wires }), "CERTIFICATE_SCOPE");
  const layers = expected.counts.map((count, d) => {
    const row = cert.rows[d + 1];
    const file = join(dir, layerName(d));
    const bytes = readFileSync(file);
    const hash = digest(bytes);
    check(row.id === "lower." + layerName(d).replace("-", ".").slice(0, -4) &&
      same(row.term, { depth: d, encoding, stateBytes: width, wireCount: wires }), "LAYER_TERM " + d);
    check(same(row.witness, { sha256: hash, stateCount: count }) &&
      bytes.length === count * width, "LAYER_SEAL " + d);
    for (let byte = 0, last = 0; byte < bytes.length; byte += width) {
      const mask = bytes.readUIntLE(byte, width);
      check(mask > last, "LAYER_ORDER " + d);
      last = mask;
    }
    return { file, d, count, hash, bytes: bytes.length };
  });
  return { ...expected, width, pairs: pairs.length, layers, scopeDocument: scope, certDocument: cert };
}

function repackage(original, control) {
  const dir = join(work, control);
  mkdirSync(dir);
  const scope = structuredClone(original.scopeDocument);
  const cert = structuredClone(original.certDocument);
  const counts = [...original.counts];
  let budget = original.budget;
  if (control === "omitted") {
    counts[1]--;
  } else {
    budget--;
    scope.cost.lowerBudget = scope.eligibility.lowerBudget = cert.cost.lowerBudget = budget;
    counts.pop();
    cert.rows.pop();
  }
  const scopeBytes = encode(scope);
  cert.scopeSha256 = digest(scopeBytes);
  for (let d = 0; d <= budget; d++) {
    const from = original.layers[d].file;
    const to = join(dir, layerName(d));
    if (control === "omitted" && d === 1) {
      const originalBytes = readFileSync(from);
      check(originalBytes.readUIntLE(0, original.width) === 0xdddd, "CONTROL_ORIGINAL_MASK");
      const remaining = originalBytes.subarray(original.width);
      writeFileSync(to, remaining);
      cert.rows[d + 1].witness = { sha256: digest(remaining), stateCount: counts[d] };
    } else {
      copyFileSync(from, to);
    }
  }
  const certBytes = encode(cert);
  writeFileSync(join(dir, "scope.json"), scopeBytes);
  writeFileSync(join(dir, "certificate.json"), certBytes);
  return { dir, pins: { ...original, scope: cert.scopeSha256, cert: digest(certBytes), counts, budget } };
}

function sourceFor(packet, budget, control) {
  const modelFiles = ["Rup.lean", "Network.lean", "OneStep.lean", "Reachability.lean"];
  const proofFiles = ["Closure.lean", "SortAdapter.lean", "ReadLayer.lean"];
  const inputs = [...modelFiles.map(name => join(models, name)), ...proofFiles.map(name => join(root, name))];
  const pieces = inputs.map(file => {
    const bytes = readFileSync(file);
    console.log("SOURCE", digest(bytes), file);
    return bytes.toString("utf8").replaceAll("\r\n", "\n");
  });
  const n = packet.wires;
  const defs = ["open SortingClosure TruthHarness.Sorting",
    "set_option Elab.async false", "set_option maxRecDepth 8192", "set_option maxHeartbeats 0"];
  const proof = [];
  const blockSize = 8;
  for (let d = 0; d <= budget; d++) {
    const layer = packet.layers[d];
    const chunks = [];
    if (layer) {
      for (let i = 0; i < layer.count; i += blockSize) {
        const chunk = "masks_" + d + "_" + i;
        const raw = "raw_" + d + "_" + i;
        const size = Math.min(blockSize, layer.count - i) * packet.width;
        defs.push("def " + raw + " : List Nat := layer_bytes% " +
          JSON.stringify(relative(work, layer.file)) + " " + (i * packet.width) + " " + size);
        defs.push("def " + chunk + " : List Nat := decodeTwo " + raw);
        chunks.push(chunk);
      }
    }
    defs.push("def layer_" + d + " : List Nat := " + (chunks.length ? chunks.join(" ++ ") : "[]"));
    defs.push("def array_" + d + " : Array Nat := layer_" + d + ".toArray");
    // Aggregate and split reduction by source chunk. Each check still uses
    // the actual next layer, with no external successor or index witness.
    for (const [prefix, statement, distribute] of [
      ["safe", x => "safeLayer " + n + " " + x, "safeLayer_append"],
      ...(d < budget ? [["cover",
        x => "covers " + n + " " + x + " array_" + (d + 1), "covers_append"]] : []),
    ]) {
      const checks = chunks.map(chunk => {
        const name = prefix + "_" + chunk;
        proof.push("private theorem " + name + " : " + statement(chunk) + " = true := by decide +kernel");
        return name;
      });
      const simplifiers = chunks.length > 1 ? [distribute, ...checks, "Bool.and_true"] : checks;
      const joined = ["layer_" + d, ...simplifiers].join(", ");
      proof.push("private theorem " + prefix + "_" + d + " : " + statement("layer_" + d) +
        (chunks.length ? " = true := by\n  simp only [" + joined + "]" : " = true := by decide +kernel"));
    }
  }
  defs.push("def levels : Nat → List Nat\n" +
    Array.from({ length: budget + 1 }, (_, d) => "  | " + d + " => layer_" + d).join("\n") +
    "\n  | _ => []");
  if (control === "omitted") {
    proof.unshift("example : nextMask (initial 4) (⟨0, 1, by decide⟩ : Comparator 4) = 0xdddd := by decide +kernel",
      "example : 0xdddd ∉ layer_1 := by decide +kernel");
  }
  proof.push("private theorem boundInitial : initial " + n + " ∈ levels 0 := by decide +kernel");
  const byDepth = (total, fn) => {
    const depths = Array.from({ length: total }, (_, d) => d);
    const pattern = depths.map(() => "h").join(" | ");
    return "  have cases : " + depths.map(d => "d = " + d).join(" ∨ ") + " := by omega\n" +
      "  rcases cases with " + pattern + " <;> subst d\n" +
      depths.map(d => "  · " + fn(d)).join("\n");
  };
  proof.push("private theorem boundClosed : ∀ d < " + budget + ", ∀ s ∈ levels d,\n" +
    "    ∀ cmp : Comparator " + n + ", nextMask s cmp ∈ levels (d + 1) := by\n" +
    "  intro d hd s hs cmp\n" + byDepth(budget, d => "exact covers_sound cover_" + d + " hs cmp"));
  proof.push("private theorem boundSafe : ∀ d ≤ " + budget + ", ∀ s ∈ levels d, ¬ goal " + n +
    " s = true := by\n  intro d hd s hs\n" +
    byDepth(budget + 1, d => "exact safeLayer_sound safe_" + d + " hs"));
  if (control === "extra-axiom") {
    proof.push("axiom review_extra_axiom : False");
  }
  const argument = control === "extra-axiom" ? "False.elim review_extra_axiom" :
    "lower_bound levels boundInitial boundClosed boundSafe";
  proof.push("theorem certificate_lower_bound : ∀ net : Network " + n + ",\n" +
    "    net.length ≤ " + budget + " → ¬ Sorts Nat.le net :=\n" +
    "  " + argument + "\n\n" +
    "#print axioms SortingClosure.excludes\n#print axioms SortingClosure.nextMask_image\n" +
    "#print axioms certificate_lower_bound");
  return ["import Lean", ...pieces, ...defs, ...proof].join("\n\n") + "\n";
}

function replay(packet, budget, module, control) {
  console.log("PIN", JSON.stringify({ base, tree, wires: packet.wires,
    certificateBudget: packet.budget, requestedBudget: budget, scope: packet.scope, cert: packet.cert,
    layers: packet.layers.map(({ d, count, hash, bytes }) => ({ d, count, hash, bytes })),
    representedTransitions: packet.counts.slice(0, -1).reduce((a, b) => a + b, 0) * packet.pairs }));
  const source = sourceFor(packet, budget, control);
  const file = module + ".lean";
  writeFileSync(join(work, file), source);
  const sourceHash = digest(source);
  console.log("LEAN_SOURCE_SHA256", sourceHash);
  if (module === "Positive") check(sourceHash === four.leanSource, "LEAN_SOURCE_SHA256");
  const result = spawnSync("lean", ["-o", module + ".olean", file], {
    cwd: work, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.signal) fail("LEAN_SIGNAL " + result.signal);
  return result;
}

function accept(result) {
  check(result.status === 0, "LEAN_EXIT " + result.status);
  const audit = result.stdout.match(/'certificate_lower_bound' depends on axioms: \[([^\]]*)\]/);
  const allowed = new Set(["propext", "Quot.sound", "Classical.choice"]);
  check(audit && audit[1].split(", ").every(name => allowed.has(name)), "LEAN_AXIOMS");
}

function checkExtraAxiom(packet) {
  const result = replay(packet, packet.budget, "UnexpectedAxiom", "extra-axiom");
  check(result.status === 0 && result.stdout.includes(
    "'certificate_lower_bound' depends on axioms: [review_extra_axiom]"), "AXIOM_CONTROL_DID_NOT_COMPILE");
  try {
    accept(result);
  } catch (error) {
    check(error.message === "LEAN_AXIOMS", error.message);
    console.log("LEAN_REJECTED extra-axiom LEAN_AXIOMS");
    return;
  }
  fail("FALSE_ACCEPT extra-axiom");
}

const mode = process.argv[2] ?? "four";
check(process.argv.length <= 3 && ["four", "omitted", "wrong-budget", "extra-axiom"].includes(mode),
  "INVALID_CASE");
const version = spawnSync("lean", ["--version"], { encoding: "utf8" });
check(version.status === 0 && version.stdout.includes(
  "version 4.36.0, x86_64-unknown-linux-gnu, commit 611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9,"),
  "LEAN_TOOLCHAIN");
process.stdout.write(version.stdout);
const original = readPacket(join(root, "evidence"), four);
if (mode === "four") {
  accept(replay(original, original.budget, "Positive"));
  console.log("LEAN_VERIFIED four");
} else if (mode === "extra-axiom") {
  checkExtraAxiom(original);
} else {
  const { dir, pins } = repackage(original, mode);
  const mutated = readPacket(dir, pins);
  console.log("MUTANT_SEAL_VALID", mode);
  if (mode === "wrong-budget") {
    accept(replay(mutated, mutated.budget, "ShortValid"));
    console.log("LEAN_VERIFIED", "four-wire budget " + mutated.budget);
    try {
      readPacket(dir, four);
      fail("FALSE_ACCEPT");
    } catch (error) {
      check(error.message.startsWith("SCOPE_BUDGET"), error.message);
      console.log("SCOPE_REJECTED", error.message);
    }
  }
  const result = replay(mutated, original.budget, "Negative", mode);
  const layerCheck = mode === "omitted" ? /covers 4 masks_0_0 array_1 = true/ :
    /covers 4 masks_3_(?:0|8|16|24) array_4 = true/;
  const errors = (result.stdout + result.stderr).split(/\r?\n/);
  const diagnostics = errors.flatMap((line, i) => line.includes(": error:") ? [i] : []);
  check(result.status === 1 && diagnostics.length === (mode === "omitted" ? 1 : 4) &&
    diagnostics.every(i => errors[i].includes("Tactic `decide` proved") &&
      layerCheck.test(errors[i + 1]) && errors[i + 2] === "is false"),
    result.status === 0 ? "FALSE_ACCEPT" : "UNEXPECTED_FAILURE");
  console.log("LEAN_REJECTED", mode,
    mode === "omitted" ? "depth 0 -> 1 missing (0,1) successor 0xdddd" : "depth 3 -> 4 missing layer");
}
