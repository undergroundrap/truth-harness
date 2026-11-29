import { spawnSync } from "node:child_process";
import { closeSync, openSync, statSync, writeSync } from "node:fs";
import { allActions, checkSortingNetwork, validateNetwork } from "./sorting-network-proof.mjs";

export function validateSatQuery({ wires, prefix, slots, tests = [] }) {
  validateNetwork(wires, prefix);
  if (!Number.isInteger(slots) || slots < 0 || prefix.length + slots > 512 || !Array.isArray(tests) ||
      Array.from(tests).some(code => !Number.isInteger(code) || code < 0 || code >= 2 ** wires) ||
      new Set(tests).size !== tests.length) throw new Error("Invalid sorting-network SAT query");
}

export function pickId(stage, choiceCount, choice) {
  return 2 * (stage * choiceCount + choice) + 1;
}

export function bitId(sample, slots, stage, wires, wire) {
  return 2 * ((sample * (slots + 1) + stage) * wires + wire) + 2;
}

export function prefixOutput(wires, prefix, code) {
  const board = Array.from({ length: wires }, (_, i) => (code >> i) & 1);
  for (const [i, j] of prefix) if (board[i] > board[j]) [board[i], board[j]] = [board[j], board[i]];
  return board;
}

export function* traceClauses(wires, prefix, slots, tests) {
  const actions = allActions(wires);
  for (let t = 0; t < slots; t++) yield actions.map((_, i) => pickId(t, actions.length, i));
  for (let sample = 0; sample < tests.length; sample++) {
    const start = prefixOutput(wires, prefix, tests[sample]);
    const bit = (stage, wire) => bitId(sample, slots, stage, wires, wire);
    for (let i = 0; i < wires; i++) yield [start[i] === 1 ? bit(0, i) : -bit(0, i)];
    for (let i = 0; i + 1 < wires; i++) yield [-bit(slots, i), bit(slots, i + 1)];
    for (let stage = 0; stage < slots; stage++) {
      for (let action = 0; action < actions.length; action++) {
        const guard = -pickId(stage, actions.length, action);
        const pair = actions[action];
        for (let i = 0; i < wires; i++) {
          const out = bit(stage + 1, i);
          if (pair && i === pair[0]) {
            const x = bit(stage, pair[0]), y = bit(stage, pair[1]);
            yield [guard, -x, -y, out];
            yield [guard, x, -out];
            yield [guard, y, -out];
          } else if (pair && i === pair[1]) {
            const x = bit(stage, pair[0]), y = bit(stage, pair[1]);
            yield [guard, x, y, -out];
            yield [guard, -x, out];
            yield [guard, -y, out];
          } else {
            const x = bit(stage, i);
            yield [guard, -x, out];
            yield [guard, x, -out];
          }
        }
      }
    }
  }
}

export function traceDimensions(wires, slots, tests) {
  const actions = 1 + wires * (wires - 1) / 2;
  const vars = Math.max(2 * slots * actions - 1, 2 * tests.length * (slots + 1) * wires, 0);
  const clauses = slots + tests.length * (2 * wires - 1 + slots * (actions * 2 * wires + 2 * (actions - 1)));
  return { clauses, vars };
}

export function writeTraceFile(file, wires, prefix, slots, tests, encoding) {
  validateSatQuery({ wires, prefix, slots, tests });
  const { clauses, vars } = (encoding?.dimensions ?? traceDimensions)(wires, slots, tests);
  const out = openSync(file, "w");
  try {
    writeSync(out, `p cnf ${vars} ${clauses}\n`);
    let batch = [];
    let written = 0;
    for (const clause of (encoding?.clauses ?? traceClauses)(wires, prefix, slots, tests)) {
      batch.push(`${clause.join(" ")} 0\n`);
      written++;
      if (batch.length === 4096) {
        writeSync(out, batch.join(""));
        batch = [];
      }
    }
    if (batch.length !== 0) writeSync(out, batch.join(""));
    if (written !== clauses) throw new Error("Emitted clause count differs from header");
  } finally {
    closeSync(out);
  }
  return { clauses, vars };
}

export function runCase({ key, wires, prefix, slots }, limits, opts = {}) {
  const tests = (opts.initialTests ?? []).slice();
  validateSatQuery({ wires, prefix, slots, tests });
  if (![limits.rounds, limits.totalSeconds, limits.solverSecondsPerRound].every(n => Number.isSafeInteger(n) && n >= 1)) {
    throw new Error("Invalid sorting-network solver budget");
  }
  const rounds = [];
  const started = Date.now();
  const saved = { key, wires, prefix, slots, tests, rounds };
  const out = opts.out ?? "/tmp";
  const solver = opts.solver ?? "/opt/lean/bin/cadical";
  const actions = allActions(wires);
  for (let i = 0; i < limits.rounds && Date.now() - started < 1000 * limits.totalSeconds; i++) {
    const cnf = `${out}/query.cnf`;
    const file = `${out}/proof.lrat`;
    const { clauses, vars } = writeTraceFile(cnf, wires, prefix, slots, tests, opts.encoding);
    const remaining = limits.totalSeconds * 1000 - (Date.now() - started);
    if (remaining <= 0) return { ...saved, status: "unresolved", reason: "budget" };
    const r = spawnSync(solver, ["--lrat", "--no-binary", "--plain", "--stats", cnf, file], {
      encoding: "utf8",
      timeout: Math.min(limits.solverSecondsPerRound * 1000, remaining),
      maxBuffer: 4 * 1024 * 1024
    });
    const record = { vars, clauses, solverStatus: r.status };
    rounds.push(record);
    if (r.status === 20) {
      saved.status = "unsat-log";
      saved.lratBytes = statSync(file).size;
      opts.onRound?.(rounds.length, record);
      return saved;
    }
    if (r.status !== 10) {
      saved.status = "unresolved";
      saved.reason = r.error?.code ?? `${r.status}/${r.signal}`;
      opts.onRound?.(rounds.length, record);
      return saved;
    }
    const assignment = new Set(r.stdout.split("\n").filter(s => s.startsWith("v ")).flatMap(s =>
      s.slice(2).trim().split(/\s+/u).map(Number).filter(x => x > 0)));
    for (const clause of (opts.encoding?.clauses ?? traceClauses)(wires, prefix, slots, tests)) {
      if (!clause.some(lit => assignment.has(Math.abs(lit)) === (lit > 0))) {
        throw new Error("Solver model fails the exact CNF");
      }
    }
    const tail = [];
    for (let stage = 0; stage < slots; stage++) {
      const id = actions.findIndex((_, j) => assignment.has(pickId(stage, actions.length, j)));
      if (id < 0) throw new Error("The model left a slot without a comparator choice");
      if (actions[id]) tail.push(actions[id]);
    }
    const checked = checkSortingNetwork(wires, prefix.concat(tail));
    if (checked.sorts) {
      opts.onRound?.(rounds.length, record);
      return { ...saved, status: "candidate", tail, checked };
    }
    const failed = checked.witness.reduce((acc, bit, index) => acc + (bit << index), 0);
    if (tests.includes(failed)) throw new Error("The decoded schedule failed an encoded test");
    tests.push(failed);
    record.counterexample = failed;
    opts.onRound?.(rounds.length, record);
  }
  return { ...saved, status: "unresolved", reason: "budget" };
}
