import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { boundedInput } from "./pit-witness.mjs";
import { parseUniqueJson } from "./unique-json.mjs";

const image = "truth-harness:automata-cost-replay";
const proofScript = "/opt/weighted-path-proof/lean-weighted-check.mjs";
const schema = "truth-harness.automata-cost-replay-report.v0";
const maxArtifact = 65536;
const headerSize = 8;
const maxPacket = headerSize + 2 * maxArtifact;
// Reviewed canonical stdout of the fixed --automata-cost --self-test profile.
const proofReceiptSha256 = "4dd0c8b88721e319316af09587d3306e4c9d3146d39bd86f632b93e030319227";
const claimTheorems = new Map([
  ["least_cost", "least_cost_distinguishing_word"],
  ["no_distinguishing_word", "no_distinguishing_word_of_unreachable_mismatches"],
]);
const applicabilityChecks = ["common_alphabet", "total_deterministic_transitions", "acceptance_xor",
  "nonnegative_exact_fees", "product_graph_binding", "weighted_distance_certificate", "claim"];
const optionalText = value => value === undefined || typeof value === "string";
const natural = value => Number.isSafeInteger(value) && value >= 0;
const decimal = value => typeof value === "string" && /^(?:0|[1-9][0-9]*)$/u.test(value);
const pair = value => Array.isArray(value) && value.length === 2 && value.every(natural);
const id = value => typeof value === "string" && /^[a-z_]+$/u.test(value);
const exact = expected => value => value === expected;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const report = fields => ({ schema_version: schema, proof_checker_backed: false, ...fields });
const exitFor = status => {
  if (status === "replayed") return 0;
  if (["declined", "rejected", "incomplete"].includes(status)) return 1;
  if (["invalid", "unverified"].includes(status)) return 2;
  throw new Error("Unexpected replay status");
};

function invalid(error) {
  return report({ status: "invalid", error, theorem_replay: { status: "not_run" } });
}

function uncertain(error) {
  return report({ status: "unverified", error, theorem_replay: { status: "unknown" } });
}

// Internal transport: two big-endian byte lengths, then the unchanged UTF-8 artifacts.
export function pack(model, certificate) {
  const artifacts = [Buffer.from(model), Buffer.from(certificate)];
  if (artifacts.some(bytes => bytes.length > maxArtifact)) throw new Error("Artifact too large");
  const header = Buffer.alloc(headerSize);
  artifacts.forEach((bytes, i) => header.writeUInt32BE(bytes.length, i * 4));
  return Buffer.concat([header, ...artifacts]);
}

export function unpack(packet) {
  if (packet.length < headerSize || packet.length > maxPacket) throw new Error("Invalid artifact packet");
  const m = packet.readUInt32BE(0), c = packet.readUInt32BE(4);
  if (m > maxArtifact || c > maxArtifact || packet.length !== headerSize + m + c) {
    throw new Error("Invalid artifact lengths");
  }
  return [utf8.decode(packet.subarray(headerSize, headerSize + m)), utf8.decode(packet.subarray(headerSize + m))];
}

function runFreshProof() {
  return spawnSync(process.execPath, [proofScript, "--automata-cost", "--self-test"], {
    timeout: 215_000, killSignal: "SIGKILL", maxBuffer: 256 * 1024, windowsHide: true,
    shell: false, stdio: ["ignore", "pipe", "pipe"],
  });
}

function matchesTheoremReceipt(receipt, theorem) {
  return [...claimTheorems.values()].includes(theorem)
    && hash(JSON.stringify(receipt, null, 2) + "\n") === proofReceiptSha256
    && receipt.theorems.includes(theorem);
}

export function replayCheckedInstance(instance, runProof = runFreshProof) {
  if (instance.status !== "accepted") {
    return report({ status: instance.status, instance, theorem_replay: { status: "not_run" } });
  }
  function failed(reason) {
    return report({ status: "unverified", instance, theorem_replay: { status: "failed", reason } });
  }
  let child;
  try {
    child = runProof();
  } catch {
    return failed("theorem_runner_failed");
  }
  if (child?.status !== 0 || child.error) return failed("theorem_runner_failed");

  let receipt;
  try {
    if (hash(child.stdout) !== proofReceiptSha256) return failed("unexpected_theorem_receipt");
    receipt = parseUniqueJson(utf8.decode(child.stdout));
  } catch {
    return failed("unexpected_theorem_receipt");
  }
  if (!matchesTheoremReceipt(receipt, instance.theorem)) return failed("unexpected_theorem_receipt");
  return report({ status: "replayed", instance, theorem_replay: {
    status: "replayed", theorem: instance.theorem,
    stdout_sha256: hash(child.stdout), receipt,
  } });
}

async function containerMain() {
  if (process.platform !== "linux" || process.getuid() === 0 || process.env.TRUTH_HARNESS_AUTOMATA_REPLAY !== "1") {
    return invalid("use_offline_replay_image");
  }
  let inputs;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > maxPacket) return invalid("invalid_artifact_packet");
      chunks.push(chunk);
    }
    inputs = unpack(Buffer.concat(chunks));
  } catch {
    return invalid("invalid_artifact_packet");
  }
  const { checkAutomataCostApplicability } = await import("./automata-cost-applicability.mjs");
  return replayCheckedInstance(checkAutomataCostApplicability(...inputs));
}

export function isLocalDockerEndpoint(endpoint, platform = process.platform) {
  if (typeof endpoint !== "string") return false;
  return platform === "win32"
    ? /^npipe:\/\/\/\/\.\/pipe\/[A-Za-z0-9_.-]+$/u.test(endpoint)
    : /^unix:\/\/\/[^\r\n\0?#]+$/u.test(endpoint);
}

function localDockerEndpoint() {
  const override = process.env.DOCKER_HOST;
  if (override && !isLocalDockerEndpoint(override)) return null;
  if (override && !process.env.DOCKER_CONTEXT) return override;
  const context = spawnSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
    timeout: 5000, maxBuffer: 4096, windowsHide: true, shell: false,
  });
  if (context.error || context.status !== 0) return null;
  const endpoint = utf8.decode(context.stdout).trimEnd();
  return isLocalDockerEndpoint(endpoint) ? endpoint : null;
}

function hasOnlyFields(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every(key => fields.includes(key));
}

function typedFields(value, required) {
  return hasOnlyFields(value, Object.keys(required))
    && Object.entries(required).every(([key, test]) => Object.hasOwn(value, key) && test(value[key]));
}

const label = value => value === null || typedFields(value, { distance: decimal, rank: natural });
const finiteLabel = value => value !== null && label(value);
function weightedFailure(value, reason) {
  if (reason === "source_zero") {
    return typedFields(value, { condition: exact(reason), vertex: natural, label, expected_distance: exact("0") })
      && value.label?.distance !== "0";
  }
  if (reason === "edge_bound") {
    return typedFields(value, { condition: exact(reason),
      reason: exact(value?.label === null ? "unlabeled_successor" : "bound_exceeded"), label,
      edge_index: natural, from: natural, to: natural, weight: decimal, from_label: finiteLabel, upper_bound: decimal })
      && BigInt(value.from_label.distance) + BigInt(value.weight) === BigInt(value.upper_bound)
      && (value.label === null || BigInt(value.label.distance) > BigInt(value.upper_bound));
  }
  return reason === "ranked_tight_predecessor" && typedFields(value, {
    condition: exact(reason), vertex: natural, label: finiteLabel,
  });
}
const passFields = {
  common_alphabet: { symbol_count: natural },
  total_deterministic_transitions: { left_states: natural, right_states: natural, symbols_per_step: exact(1) },
  acceptance_xor: { semantics: exact("exactly_one_accepts_at_word_end") },
  nonnegative_exact_fees: { charged_at: exact("before_transition"), override_count: natural },
  product_graph_binding: { vertex_count: natural, edge_count: natural, source: natural },
  weighted_distance_certificate: { labeled_count: natural },
};
const side = value => value === "left" || value === "right";
const failFields = {
  common_alphabet: { expected_distinct_nonempty_symbol_ids: {} },
  total_deterministic_transitions: {
    start_outside_machine: { side },
    symbol_count_mismatch: { side, row: natural },
    multiple_successors: { side, row: natural, column: natural },
    expected_one_in_range_state: { side, row: natural, column: natural },
  },
  acceptance_xor: { accepting_state_outside_machine: {} },
  nonnegative_exact_fees: {
    expected_one_canonical_natural_fee_per_symbol: {}, invalid_fee_override: { index: natural },
    duplicate_fee_override: { index: natural },
  },
  product_graph_binding: {
    product_exceeds_limits: {}, invalid_weighted_certificate: {}, graph_dimensions_or_source_mismatch: {},
    product_edge_mismatch: { edge_index: natural },
  },
  claim: {
    reachable_mismatch: { minimum_cost: decimal },
    unknown_symbol_in_word: { word_index: natural },
    word_does_not_distinguish: {},
    word_cost_mismatch: { actual_cost: decimal },
    word_not_minimal: { minimum_cost: value => value === null || decimal(value) },
  },
};

function matchesCheck(name, check) {
  if (check?.status === "not_checked") return typedFields(check, { status: exact("not_checked") });
  if (check?.status === "fail") {
    if (name === "weighted_distance_certificate") {
      return typedFields(check, { status: exact("fail"), reason: id,
        weighted_failure: value => weightedFailure(value, check.reason) });
    }
    const fields = failFields[name];
    return Object.hasOwn(fields, check.reason)
      && typedFields(check, { status: exact("fail"), reason: id, ...fields[check.reason] });
  }
  if (check?.status !== "pass") return false;
  const fields = name !== "claim" ? passFields[name] : check.kind === "least_cost"
    ? { kind: exact("least_cost"), minimum_cost: decimal, terminal_pair: pair, word_length: natural }
    : { kind: exact("no_distinguishing_word") };
  return typedFields(check, { status: exact("pass"), ...fields });
}

function matchesClaimFailure(check, model) {
  const { claim, alphabet } = parseUniqueJson(model, { naturalNumbersOnly: true });
  if (check.reason === "reachable_mismatch") return claim?.kind === "no_distinguishing_word";
  if (claim?.kind !== "least_cost" || !decimal(claim.cost) || !Array.isArray(claim.word)) return false;
  if (check.reason === "word_cost_mismatch") return check.actual_cost !== claim.cost;
  if (check.reason === "word_not_minimal") {
    return check.minimum_cost !== null && BigInt(check.minimum_cost) < BigInt(claim.cost);
  }
  return check.reason !== "unknown_symbol_in_word" || (Array.isArray(alphabet)
    && check.word_index < claim.word.length && !alphabet.includes(claim.word[check.word_index]));
}

function matchesInstance(instance, model, certificate) {
  if (!hasOnlyFields(instance, ["schema_version", "scope", "proof_checker_backed", "status", "model_sha256",
    "certificate_sha256", "checks", "theorem", "needed", "error"])
    || instance.schema_version !== "truth-harness.automata-cost-applicability-report.v0"
    || instance.scope !== "supplied-finite-automata-model" || instance.proof_checker_backed !== false
    || !optionalText(instance.theorem) || !optionalText(instance.needed) || !optionalText(instance.error)
    || (instance.checks === undefined
      ? instance.status !== "invalid"
      : !hasOnlyFields(instance.checks, applicabilityChecks)
        || !applicabilityChecks.every(name => matchesCheck(name, instance.checks[name])))) return false;

  if (instance.checks === undefined) {
    return instance.error === "invalid_model" && instance.model_sha256 === undefined
      && instance.certificate_sha256 === undefined && instance.theorem === undefined && instance.needed === undefined;
  }
  if (instance.model_sha256 !== hash(model) || instance.error !== undefined) return false;
  const path = applicabilityChecks.map(name => instance.checks[name].status);
  const passes = path.indexOf("fail") === -1 ? path.lastIndexOf("pass") + 1 : path.indexOf("fail");
  if (path.slice(0, passes).some(status => status !== "pass")) return false;
  if (instance.status !== "accepted") {
    if (instance.theorem !== undefined) return false;
    if (instance.status === "incomplete") return passes === 4
      && path.slice(4).every(status => status === "not_checked")
      && instance.needed === "weighted_path_certificate" && instance.certificate_sha256 === undefined;
    if (instance.needed !== undefined || path[passes] !== "fail"
      || path.slice(passes + 1).some(status => status !== "not_checked")) return false;
    if (instance.status === "rejected") {
      if (instance.certificate_sha256 !== hash(certificate)) return false;
      if (passes === 6) return matchesClaimFailure(instance.checks.claim, model);
      return passes === 5 || (passes === 4 && ["graph_dimensions_or_source_mismatch", "product_edge_mismatch"]
        .includes(instance.checks.product_graph_binding.reason));
    }
    if (instance.certificate_sha256 !== undefined) return false;
    if (instance.status === "declined") return passes < 4
      || (passes === 4 && instance.checks.product_graph_binding.reason === "product_exceeds_limits");
    return instance.status === "invalid" && passes === 4
      && instance.checks.product_graph_binding.reason === "invalid_weighted_certificate";
  }
  if (passes !== applicabilityChecks.length || instance.needed !== undefined
    || instance.certificate_sha256 !== hash(certificate)) return false;
  const request = parseUniqueJson(model, { naturalNumbersOnly: true });
  if (request?.schema_version !== "truth-harness.automata-cost-instance.v0") return false;
  const { claim } = request;
  const least = claim?.kind === "least_cost";
  return typeof instance.theorem === "string" && claimTheorems.get(claim?.kind) === instance.theorem
    && instance.checks.claim.kind === claim.kind
    && hasOnlyFields(claim, least ? ["kind", "word", "cost"] : ["kind"])
    && (!least || (decimal(claim.cost) && claim.cost.length <= 128 && Array.isArray(claim.word)
      && claim.word.length <= 4096 && claim.word.every(token => typeof token === "string" && /^[A-Za-z0-9_.-]{1,64}$/u.test(token))
      && instance.checks.claim.minimum_cost === claim.cost && instance.checks.claim.word_length === claim.word.length));
}

export function readImageReport(run, model, certificate) {
  if (run.error || ![0, 1, 2].includes(run.status)) return uncertain("offline_image_execution_failed");
  try {
    const result = parseUniqueJson(utf8.decode(run.stdout));
    if (!hasOnlyFields(result, ["schema_version", "proof_checker_backed", "status", "instance", "theorem_replay", "error"])
      || result.schema_version !== schema || result.proof_checker_backed !== false
      || !optionalText(result.error) || exitFor(result.status) !== run.status) {
      return uncertain("unexpected_offline_image_output");
    }
    const { instance, theorem_replay: formal } = result;
    if (instance !== undefined && !matchesInstance(instance, model, certificate)) {
      return uncertain("unexpected_offline_image_output");
    }
    if (instance === undefined ? typeof result.error !== "string" : result.error !== undefined) {
      return uncertain("unexpected_offline_image_output");
    }
    if (result.status === "replayed") {
      if (instance?.status !== "accepted"
        || !hasOnlyFields(formal, ["status", "theorem", "stdout_sha256", "receipt"])
        || formal.status !== "replayed" || formal.theorem !== instance.theorem
        || !matchesTheoremReceipt(formal.receipt, instance.theorem)
        || formal.stdout_sha256 !== proofReceiptSha256) {
        return uncertain("unexpected_offline_image_output");
      }
    } else {
      const expectedPhase = result.status === "unverified"
        ? instance?.status === "accepted" ? "failed" : "unknown"
        : "not_run";
      if (!hasOnlyFields(formal, ["status", "reason"]) || formal.status !== expectedPhase || !optionalText(formal.reason)
        || (expectedPhase === "failed"
          ? !["theorem_runner_failed", "unexpected_theorem_receipt"].includes(formal.reason)
          : formal.reason !== undefined)
        || (expectedPhase === "not_run" && instance && instance.status !== result.status)
        || (["declined", "rejected", "incomplete"].includes(result.status) && instance === undefined)
        || (expectedPhase === "unknown" && instance)) return uncertain("unexpected_offline_image_output");
    }
    return result;
  } catch {
    return uncertain("unexpected_offline_image_output");
  }
}

async function hostMain(args) {
  if (args.length !== 2 || args.some(arg => arg.startsWith("--")) || args.filter(arg => arg === "-").length > 1) {
    return invalid("Usage: node tools/automata-cost-replay.mjs <model.json|-> <certificate.json|->");
  }

  let model, certificate;
  try {
    model = await boundedInput(args[0]);
    certificate = await boundedInput(args[1]);
  } catch {
    return invalid("input_read_failed");
  }
  const endpoint = localDockerEndpoint();
  if (!endpoint) {
    return report({ status: "unverified", error: "local_docker_endpoint_required", theorem_replay: { status: "not_run" } });
  }
  // Pin the run to the checked endpoint rather than resolving the active context again.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !["DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"].includes(key.toUpperCase())));
  const run = spawnSync("docker", ["--host", endpoint, "run", "--pull=never", "--rm", "--init", "--network", "none", "--read-only",
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64", "--memory", "1g",
    "--memory-swap", "1g", "--tmpfs", "/tmp:rw,nosuid,nodev,size=128m", "-i", image], {
    env, input: pack(model, certificate), timeout: 240_000, killSignal: "SIGKILL",
    maxBuffer: 256 * 1024, windowsHide: true, shell: false,
  });
  return readImageReport(run, model, certificate);
}

const main = import.meta.main ?? (process.argv[1] &&
  await realpath(process.argv[1]).catch(() => null) === await realpath(fileURLToPath(import.meta.url)));
if (main) {
  const args = process.argv.slice(2);
  let result;
  try {
    result = args.length === 1 && args[0] === "--in-container" ? await containerMain() : await hostMain(args);
  } catch {
    result = uncertain("replay_tool_failure");
  }
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = exitFor(result.status);
}
