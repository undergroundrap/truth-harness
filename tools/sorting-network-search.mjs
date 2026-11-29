import { binaryBasis, inversionMask, runPacked, validateNetwork } from "./sorting-network-proof.mjs";

export function searchDeletionNeighborhood(wires, baseline, { maxCandidateEvaluations, witnessLimit }) {
  validateNetwork(wires, baseline);
  if (!Number.isInteger(maxCandidateEvaluations) || maxCandidateEvaluations < 1 ||
      !Number.isInteger(witnessLimit) || witnessLimit < 1 || witnessLimit > 64 || baseline.length < 2) {
    throw new Error("Invalid sorting-network search budget");
  }
  const pairs = [];
  for (let i = 0; i < wires; i++) for (let j = i + 1; j < wires; j++) pairs.push([i, j]);
  const fullBasis = binaryBasis(wires);
  const sampleBasis = fullBasis.map(() => 0n);
  const witnesses = [];
  const scheduled = baseline.length * (1 + (baseline.length - 1) * (pairs.length - 1));
  const slices = [];
  let evaluated = 0;
  let screened = 0;
  let fullChecks = 0;
  let solution = null;

  function test(candidate) {
    evaluated++;
    if (inversionMask(runPacked(sampleBasis, candidate)) !== 0n) {
      screened++;
      return;
    }
    fullChecks++;
    const failures = inversionMask(runPacked(fullBasis, candidate));
    if (failures === 0n) {
      solution = candidate.slice();
      return;
    }
    if (witnesses.length === witnessLimit) return;
    const code = (failures & -failures).toString(2).length - 1;
    const column = 1n << BigInt(witnesses.length);
    witnesses.push(code);
    for (let i = 0; i < wires; i++) if ((code & (1 << i)) !== 0) sampleBasis[i] |= column;
  }

  for (let deletion = 0; deletion < baseline.length && !solution && evaluated < maxCandidateEvaluations; deletion++) {
    const start = evaluated;
    const candidate = baseline.slice(0, deletion).concat(baseline.slice(deletion + 1));
    test(candidate);
    for (let index = 0; index < candidate.length && !solution && evaluated < maxCandidateEvaluations; index++) {
      const original = candidate[index];
      for (const pair of pairs) {
        if (solution || evaluated >= maxCandidateEvaluations) break;
        if (pair[0] === original[0] && pair[1] === original[1]) continue;
        candidate[index] = pair;
        test(candidate);
      }
      candidate[index] = original;
    }
    slices.push({ deletion, evaluated: evaluated - start });
  }
  return {
    scheduled, evaluated, screened, fullChecks, witnesses, slices, solution,
    status: solution ? "candidate" : evaluated === scheduled ? "neighborhood-exhausted" : "budget-exhausted"
  };
}
