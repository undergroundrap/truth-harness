import { spawnSync } from "node:child_process";

export const integerLiteral = value => value < 0n ? "(- " + String(-value) + ")" : String(value);
export const largestPrice = 10n ** 128n - 1n;

export function runZ3PriceModel(clauses, names, limit) {
  const lines = [...clauses, "(check-sat)", "(get-value (" + names.join(" ") + "))"];
  const result = spawnSync("z3", ["-in", "-smt2"], {
    input: lines.join("\n"), encoding: "utf8", timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true
  });
  if (result.error) return { status: "unavailable" };
  const output = result.stdout.trim();
  const status = output.split(/\r?\n/u, 1)[0];
  if (status === "unsat") return { status };
  if (status !== "sat" || result.status !== 0) return { status: "unavailable" };
  const assignments = [...output.matchAll(/\((p[0-9]+)\s+([0-9]+)\)/gu)];
  const mapping = new Map(assignments.map(([, name, amount]) => [name, BigInt(amount)]));
  if (mapping.size !== names.length || assignments.length !== names.length) return { status: "unavailable" };
  const prices = names.map(name => mapping.get(name));
  if (prices.some(amount => amount === undefined || amount > limit)) return { status: "unavailable" };
  return { status: "sat", prices };
}
