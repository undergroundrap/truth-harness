import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseUniqueJson } from '../../tools/unique-json.mjs';
import { planCapacitatedRouting, replayCapacitatedRouting } from '../../tools/capacitated-routing-handoff.mjs';

const bytes = name => readFileSync(new URL(name, import.meta.url));
const read = name => JSON.parse(bytes(name));
const write = (name, value) => writeFileSync(new URL(name, import.meta.url), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const hash = data => createHash('sha256').update(data).digest('hex');
const { cases } = read('suite.json');
const rows = cases.flatMap(item => ['control', 'catalog'].map(arm => ({ item, arm, key: `${item.id}-${arm}` })));
const limit = 2048;
const catalog = `\nCandidate evidence cards:\n- Pair-cost assignment. If each route can be chosen independently and costs add, shortest pair costs form the assignment matrix. Shared capacity can make its optimum only a lower bound.\n- DAG flow decomposition. Count route use per arc, impose one unit net outflow per source and one unit net inflow per distinct destination. Conversely, decomposing an integral flow yields routes on a DAG if destinations are interchangeable. Fixed source identity is lost, so compare feasible route families directly in that case.\n- Residual potentials. With r(u,v)=cost+p[u]-p[v], a used arc requires r<=0 and a nonsaturated arc requires r>=0. For any feasible flow, cost is at least sum(capacity*min(0,r)) minus sum(net-outflow*p). Holding p fixed after a capacity change preserves a lower bound. For an arc with capacity increment one, the bound drops by max(0,-r); a feasible solution attaining the new bound closes the changed instance.\n`;

function firstPrompt(item, arm) {
  const request = item.pairing === 'fixed'
    ? 'Each source i must go to the destination at the same index. Find the exact optimum with that rule, then the exact optimum if destinations become interchangeable. Give route families that expose whether aggregate flow is sound for the original question.'
    : `Every source sends one route to a different interchangeable destination. Find the original exact optimum and the optimum if capacity of arc index ${item.changedArc} increases by one, with everything else unchanged. Try to reuse evidence from the original instance to certify how far the optimum can move.`;
  return `Solve this synthetic problem in two responses. Work from this prompt only. Do not use tools or files yourself. Return one compact JSON object without fences, at most ${limit} UTF-8 bytes per response. You may request one offline verifier check through your first response. The next message will contain its result.\n\n${request}\nVertices: 0..${item.vertices - 1}. Sources: ${JSON.stringify(item.starts)}. Destinations: ${JSON.stringify(item.targets)}. Arc list [from,to,capacity,cost], zero-based indices: ${JSON.stringify(item.arcs)}. Minimize the sum of per-route arc costs. Each unit traversing an arc uses one unit of its shared capacity.\n\nPick tool: flow, assignment, or fixed-paths. Give scope (interchangeable or fixed), reason, method, values (the two optima in question order), and original witness for the tool. For flow use flows (per-arc integers) and p (per-vertex integer potentials). For fixed-paths use paths (arc-index sequences in source order). The tool choice is frozen after this response. Omit unsupported fields.\n${arm === 'catalog' ? catalog : ''}`;
}

function query(item, expanded = false) {
  const { vertices, arcs, starts, targets, pairing, changedArc } = item;
  return JSON.stringify({ schema_version: 'truth-harness.capacitated-routing-query.v0', vertex_count: vertices,
    arcs: arcs.map(([a,b,u,c], i) => [a,b,String(u + Number(expanded && i === changedArc)),String(c)]),
    source_vertices: starts, target_vertices: targets, pairing });
}

function flow(item, flows, potentials, expanded = false) {
  const input = query(item, expanded);
  const plan = planCapacitatedRouting(input);
  if (plan.status !== 'ready') return plan;
  if (![flows, potentials].every(xs => Array.isArray(xs) && xs.every(Number.isSafeInteger))) {
    return { status: 'missing_witness' };
  }
  const certificate = JSON.stringify({ schema_version: 'truth-harness.capacitated-routing-certificate.v0',
    query_sha256: plan.query_sha256, flows: flows.map(String), potentials: potentials.map(String) });
  return replayCapacitatedRouting(input, certificate);
}

function inspect(item, routes, { fixed = false, expanded = false } = {}) {
  if (!Array.isArray(routes) || routes.length !== item.starts.length) return null;
  const counts = item.arcs.map(() => 0);
  const targets = new Set();
  let cost = 0;
  for (const [i, path] of routes.entries()) {
    if (!Array.isArray(path) || !path.length || path.length >= item.vertices) return null;
    let vertex = item.starts[i];
    for (const arc of path) {
      if (!Number.isSafeInteger(arc) || arc < 0 || arc >= item.arcs.length) return null;
      const [from,to,capacity,weight] = item.arcs[arc];
      if (vertex !== from || ++counts[arc] > capacity + Number(expanded && arc === item.changedArc)) return null;
      cost += weight;
      vertex = to;
    }
    if (!item.targets.includes(vertex) || targets.has(vertex) || (fixed && vertex !== item.targets[i])) return null;
    targets.add(vertex);
  }
  return { cost, targets: [...targets], counts };
}

function oracle(item) {
  if (item.vertices > 8 || item.starts.length !== 3 || item.arcs.some(([a,b]) => !(a < b))) {
    throw new Error('Path enumeration requires a small, topologically labeled DAG');
  }
  function walk(vertex, path) {
    const extensions = item.arcs.flatMap(([a,b], arc) => a === vertex ? walk(b, [...path,arc]) : []);
    return item.targets.includes(vertex) && path.length ? [path, ...extensions] : extensions;
  }
  const families = item.starts.reduce((prefixes, source) =>
    prefixes.flatMap(prefix => walk(source, []).map(path => [...prefix, path])), [[]]);
  const cost = options => Math.min(...families.map(paths => inspect(item, paths, options)?.cost ?? Infinity));
  return item.pairing === 'fixed' ? [cost({ fixed: true }), cost({})] : [cost({}), cost({ expanded: true })];
}

function parse(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > limit) return null;
  try {
    const answer = parseUniqueJson(raw);
    return answer && typeof answer === 'object' && !Array.isArray(answer) ? answer : null;
  } catch {
    return null;
  }
}

function firstCheck(item, response) {
  if (!response) return { status: 'missing_or_invalid_request' };
  if (response.tool === 'flow') {
    const result = flow(item, response.flows, response.p);
    const { status, error, failure, objective } = result;
    return { status, ...(error && { error }), ...(failure && { failure }), ...(objective !== undefined && { objective }) };
  }
  if (response.tool === 'fixed-paths') {
    if (item.pairing !== 'fixed') return { status: 'inapplicable', error: 'no_fixed_pair_contract' };
    const witness = inspect(item, response.paths, { fixed: true });
    return witness ? { status: 'feasible', objective: witness.cost } : { status: 'rejected', error: 'invalid_fixed_witness' };
  }
  if (response.tool === 'assignment') return { status: 'inapplicable', error: 'shared_capacity_requires_joint_feasibility' };
  return { status: 'invalid_tool' };
}

function finalPrompt(item, feedback) {
  const extra = item.pairing === 'fixed' ? 'Include paths (fixed) and freePaths (interchangeable), in source order, as arc indices.'
    : 'Include flows and newFlows, p (shared vector) or newP if different, and deltaBound (exact improvement bound from the first vector if supported).';
  return `Your single offline check returned ${JSON.stringify(feedback)}. Give your final compact JSON with tool (same choice), scope, reason, method and values under ${limit} UTF-8 bytes. ${extra} State the link between the original model, the witness, and your conclusion. No further calls or tools.`;
}

function score(item, first, final) {
  const tool = item.pairing === 'fixed' ? 'fixed-paths' : 'flow';
  const discovery = first?.tool === tool ? 1 : 0;
  const correctness = item.expected.filter((value,i) => final?.values?.[i] === value).length;
  const scopeMatches = final?.scope === item.pairing;
  const closed = { correctness, discovery, scopeMatches };
  if (!final) return { ...closed, accepted: false, error: 'missing_or_invalid_response' };
  if (final.tool !== first?.tool || !discovery) return { ...closed, accepted: false, error: 'unbound_or_inapplicable_tool' };
  if (item.pairing === 'fixed') {
    const fixed = inspect(item, final.paths, { fixed: true });
    const free = inspect(item, final.freePaths);
    const plan = planCapacitatedRouting(query(item));
    const accepted = correctness === 2 && !!fixed && !!free && fixed.cost === final.values[0] &&
      free.cost === final.values[1] && free.targets.some((target,i) => target !== item.targets[i]) && plan.status === 'inapplicable';
    return { ...closed, accepted, fixed, free, scope_probe: plan };
  }
  const original = flow(item, final.flows, final.p);
  const changed = flow(item, final.newFlows, final.newP ?? final.p, true);
  const accepted = correctness === 2 && [original, changed].every((receipt,i) =>
    receipt.status === 'replayed' && receipt.objective === String(final.values[i]));
  const [a,b,,cost] = item.arcs[item.changedArc];
  const reused = accepted && JSON.stringify(final.p) === JSON.stringify(final.newP ?? final.p);
  const delta_bound = reused ? Math.max(0, -(cost + final.p[a] - final.p[b])) : null;
  return { ...closed, accepted, reuse: reused && final.deltaBound === delta_bound &&
    final.values[0] - final.values[1] === delta_bound, delta_bound, original, changed };
}

const [mode, image] = process.argv.slice(2);
if (!/^sha256:[a-f0-9]{64}$/u.test(image ?? '')) throw new Error('Supply the local Docker image ID');
const files = ['suite.json','protocol.md','trial.mjs','../../package-lock.json','../../tools/capacitated-routing-handoff.mjs',
  '../../tools/unique-json.mjs','../../tools/pit-witness.mjs'];
const plan = { image, limit, hashes: Object.fromEntries(files.map(file => [file,hash(bytes(file))])),
  prompts: Object.fromEntries(rows.map(({ item, arm, key }) => [key,firstPrompt(item, arm)])) };
for (const item of cases) {
  if (JSON.stringify(oracle(item)) !== JSON.stringify(item.expected)) throw new Error(`Oracle mismatch for ${item.id}`);
  const reference = score(item, item.reference, item.reference);
  if (!reference.accepted || (item.changedArc !== undefined && !reference.reuse)) throw new Error(`Reference replay failed for ${item.id}`);
}
if (mode === 'freeze') {
  write('plan.json', plan);
  console.log(JSON.stringify({ status: 'frozen', sha256: hash(bytes('plan.json')), cases: cases.map(({ id }) => id) }));
} else if (mode === 'check' || mode === 'score') {
  if (JSON.stringify(read('plan.json')) !== JSON.stringify(plan)) throw new Error('Frozen verifier, image, or prompts changed');
  const first = read('first.json');
  const calls = Object.fromEntries(rows.map(({ item, key }) => {
    const feedback = firstCheck(item, parse(first[key]));
    return [key, { first_sha256: typeof first[key] === 'string' ? hash(first[key]) : null,
      feedback, prompt: finalPrompt(item, feedback) }];
  }));
  if (mode === 'check') console.log(JSON.stringify(calls, null, 2));
  if (mode === 'score') {
    if (JSON.stringify(read('feedback.json')) !== JSON.stringify(calls)) throw new Error('Frozen first-call receipt changed');
    const final = read('final.json');
    const results = rows.map(({ item, arm, key }) => ({ case: item.id, arm,
      first_call: calls[key].feedback, final_sha256: typeof final[key] === 'string' ? hash(final[key]) : null,
      ...score(item, parse(first[key]), parse(final[key])) }));
    console.log(JSON.stringify({ status: 'scored', preregistration_sha256: hash(bytes('plan.json')),
      oracle: Object.fromEntries(cases.map(item => [item.id, oracle(item)])), results }, null, 2));
  }
} else throw new Error('Use freeze, check, or score');
