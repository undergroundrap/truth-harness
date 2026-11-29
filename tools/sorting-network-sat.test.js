import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import * as frame from "./sorting-network-sat-frame.mjs";
import { traceDimensions, writeTraceFile } from "./sorting-network-sat.mjs";

it("streams the frozen raw formula with the exact compiled clause order", () => {
  const temp = mkdtempSync(join(tmpdir(), "truth-harness-sortnet-"));
  try {
    const dimacs = join(temp, "query.cnf");
    expect(writeTraceFile(dimacs, 3, [], 2, [1, 5, 3, 2], frame)).toEqual({ vars: 76, clauses: 230 });
    const frozen = new URL("../evidence/sorting-network/raw-sat/query.cnf", import.meta.url);
    expect(readFileSync(dimacs).equals(readFileSync(frozen))).toBe(true);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

it("computes both unrestricted formula sizes for the same 15 sample inputs", () => {
  const tests = Array.from({ length: 15 }, (_, i) => i);
  expect(traceDimensions(14, 50, tests)).toEqual({ vars: 21420, clauses: 2068955 });
  expect(frame.dimensions(14, 50, tests)).toEqual({ vars: 21770, clauses: 463155 });
});
