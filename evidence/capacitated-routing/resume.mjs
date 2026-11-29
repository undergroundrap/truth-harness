import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseUniqueJson } from '../../tools/unique-json.mjs';
import { planCapacitatedRouting, replayCapacitatedRouting } from '../../tools/capacitated-routing-handoff.mjs';

const file = name => new URL(name, import.meta.url);
const bytes = name => readFileSync(file(name));
const read = name => JSON.parse(bytes(name));
const hash = text => createHash('sha256').update(text).digest('hex');
const [mode, image] = process.argv.slice(2);
const [item] = read('suite.json').cases;
const study = read('plan.json');
const earlier = read('scored.json');
const verified = earlier.results.find(r => r.case === 'canal' && r.arm === 'catalog');
const evidence = JSON.parse(read('final.json')['canal-catalog']);
const limit = 2048;
if (study.image !== image || hash(bytes('plan.json')) !== earlier.preregistration_sha256 || !verified?.reuse ||
    hash(read('final.json')['canal-catalog']) !== verified.final_sha256) throw new Error('Prior accepted evidence is not bound');

function verify(capacity, flows, p) {
  if (![flows,p].every(xs => Array.isArray(xs) && xs.every(Number.isSafeInteger))) return { status: 'missing_witness' };
  const query = JSON.stringify({ schema_version: 'truth-harness.capacitated-routing-query.v0', vertex_count: item.vertices,
    arcs: item.arcs.map(([a,b,u,c], i) => [a,b,String(i === item.changedArc ? capacity : u),String(c)]),
    source_vertices: item.starts, target_vertices: item.targets, pairing: item.pairing });
  const { query_sha256 } = planCapacitatedRouting(query);
  const submission = JSON.stringify({ schema_version: 'truth-harness.capacitated-routing-certificate.v0',
    query_sha256, flows: flows.map(String), potentials: p.map(String) });
  return replayCapacitatedRouting(query, submission);
}

const original = verify(1, evidence.flows, evidence.p);
const previous = verify(2, evidence.newFlows, evidence.p);
for (const [replay, stored] of [[original,verified.original],[previous,verified.changed]]) {
  if (replay.status !== 'replayed' || JSON.stringify(replay) !== JSON.stringify(stored)) {
    throw new Error('Prior certificate did not independently replay');
  }
}
const [from,to,,cost] = item.arcs[item.changedArc];
const oldReduced = cost + evidence.p[from] - evidence.p[to];
const expectedBound = Number(previous.lower_bound) + Math.min(0, oldReduced);
const reference = verify(3, evidence.newFlows, [0,-1,1,1,-2,-1,-1,4]);
const negative = verify(3, evidence.newFlows, evidence.p);
if (reference.status !== 'replayed' || reference.objective !== '2' || expectedBound !== -5 ||
    negative.failure?.condition !== 'residual_cost') throw new Error('Continuation controls failed');

const prompt = `Resume a synthetic routing problem from these independently replayed records. Do not use tools or files. Return one compact JSON object under ${limit} UTF-8 bytes without fences.\n\nOriginal scope: directed acyclic graph and interchangeable destinations. Each source sends one route to a distinct destination. Arc capacities apply to the combined route usage and costs add per unit. Sources ${JSON.stringify(item.starts)}, destinations ${JSON.stringify(item.targets)}. Arc list for capacity 1 [from,to,capacity,cost]: ${JSON.stringify(item.arcs)}. Arc indices and vertex indices are zero-based.\n\nPrior replay A found optimum and lower bound ${original.objective} with capacity 1 on arc 3, using flows ${JSON.stringify(evidence.flows)}. Prior replay B found optimum and lower bound ${previous.objective} with capacity 2 on arc 3, using flows ${JSON.stringify(evidence.newFlows)}. Both used potentials ${JSON.stringify(evidence.p)} and the reduced-cost convention r=c+p[from]-p[to].\n\nContinue to capacity 3 on arc 3, with every other input unchanged. First compute the bound inherited from prior potentials and say whether it determines the new optimum. Then try to provide a fully replayable certificate for the new optimum. Give inheritedBound, objective, flows (by arc), p (by vertex), and method explaining which prior evidence survives the change and why. Omit unsupported conclusions.`;

const binding = { image, prompt, priorEvidence: hash(bytes('scored.json')), runner: hash(bytes('resume.mjs')) };
if (mode === 'freeze') {
  writeFileSync(file('resume-plan.json'), JSON.stringify(binding, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: 'frozen', plan_sha256: hash(bytes('resume-plan.json')) }));
} else if (mode === 'score') {
  if (JSON.stringify(read('resume-plan.json')) !== JSON.stringify(binding)) throw new Error('Continuation plan changed');
  const raw = read('resume-answer.json').raw;
  let response;
  if (typeof raw === 'string' && Buffer.byteLength(raw) <= limit) {
    try { response = parseUniqueJson(raw); } catch { /* A malformed response earns no replay. */ }
  }
  const checked = verify(3, response?.flows, response?.p);
  console.log(JSON.stringify({ inherited_bound: expectedBound, inherited_bound_correct: response?.inheritedBound === expectedBound,
    accepted: checked.status === 'replayed' && checked.objective === String(response?.objective),
    response_sha256: typeof raw === 'string' ? hash(raw) : null,
    prior_receipt: previous, old_potentials_rejected: negative, changed_receipt: checked }, null, 2));
} else throw new Error('Use freeze or score');
