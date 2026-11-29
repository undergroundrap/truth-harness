import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseUniqueJson } from '../../tools/unique-json.mjs';
import { planWeightedAssignmentHandoff, replayWeightedAssignmentHandoff } from '../../tools/weighted-assignment-handoff.mjs';

const local = (name) => new URL(name, import.meta.url);
const bytes = (name) => readFileSync(local(name));
const read = (name) => JSON.parse(bytes(name));
const write = (name, value) => writeFileSync(local(name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const hash = (data) => createHash('sha256').update(data).digest('hex');
const suite = read('suite.json');
const arms = ['control', 'evidence'];
const outputLimit = 2048;
const sources = [
  'suite.json', 'protocol.md', 'study.mjs', '../../package-lock.json',
  '../../tools/unique-json.mjs', '../../tools/weighted-assignment-handoff.mjs',
  '../../tools/weighted-path-certificate.mjs', '../../tools/assignment-certificate.mjs',
  '../../docs/examples/lean-weighted-check/Challenge.lean',
  '../../docs/examples/lean-assignment-check/Challenge.lean',
];

const evidence = `
Reusable evidence catalog. Select applicable results and identify the scope of their use.
- Weighted path certificate soundness (weighted_path_certificate_sound). In a nonnegative integer directed graph, the source has distance 0. On every edge from a finite label, the successor is labeled and d[v] <= d[u]+w. Every finite non-source label has a tight incoming edge from a smaller rank. Summing inequalities bounds d[v] by any path cost, and descending ranks constructs a path of cost d[v]. An unlabeled vertex cannot be reached.
- Exact assignment lower bound and tightness (assignment_potentials_lower_bound, assignment_tight_certificate_sound). In a square one-to-one assignment, omit unreachable pairs. Integer potentials u[i]+v[j] <= c[i,j] on every allowed pair sum to a lower bound over any permutation. A feasible permutation reaching that sum is optimal. Transfer to graph routes requires that the selected pair costs can be realized simultaneously and added, which is guaranteed when edges can be shared freely and are charged per route.
- Hall deficiency. A subset of rows with fewer eligible columns than rows certifies infeasibility of a distinct assignment. This result assumes the allowed-pair graph represents eligibility; it says nothing about route edge capacities.
`;

function prompt(item, arm) {
  return `Solve this synthetic problem with the stated inputs. Use this prompt alone, with no tools or files. Return a single compact JSON object as your final answer, under ${outputLimit} UTF-8 bytes, without fences. Your output will go to a deterministic independent verifier. The verifier's interface and budget are the same for all solvers.

${item.question}
Vertices are 0 through ${item.graph.vertex_count - 1}. Directed edges [from,to,weight]: ${JSON.stringify(item.graph.edges)}.
Starts, in row order: ${JSON.stringify(item.starts)}. Destinations, in column order: ${JSON.stringify(item.destinations)}.

Give verdict (optimal, refuted, gap, or unresolved), value (integer optimum, or the cheaper witness cost if refuted), scope (independent or coupled), reason (which input facts support your scope decision), and method (the reusable reasoning behind your conclusion). Provide any applicable verifier inputs. For a weighted handoff: labels (one vector per start, indexed by vertex, entries null or [distance,rank]), columns (zero-based column per row), u and v (row and column potential vectors). For a path witness: paths (one vertex sequence per start), plus relaxedPaths if demonstrating a gap. Omit fields you cannot support and do not invent evidence.
${arm === 'evidence' ? evidence : ''}`;
}

function inspectPaths(item, paths) {
  const { graph, starts, destinations, capacities } = item;
  if (!Array.isArray(paths) || paths.length !== starts.length) return null;
  const weights = new Map(graph.edges.map(([a,b,w]) => [`${a},${b}`, w]));
  const uses = new Map();
  const assigned = new Set();
  let cost = 0;
  for (const [row, path] of paths.entries()) {
    if (!Array.isArray(path) || path.length < 2 || path.length > graph.vertex_count ||
        !path.every(Number.isSafeInteger) || path[0] !== starts[row]) return null;
    const end = path.at(-1);
    if (!destinations.includes(end) || assigned.has(end)) return null;
    assigned.add(end);
    for (let i = 1; i < path.length; i++) {
      const edge = `${path[i - 1]},${path[i]}`;
      if (!weights.has(edge)) return null;
      cost += weights.get(edge);
      uses.set(edge, (uses.get(edge) ?? 0) + 1);
    }
  }
  const violations = capacities.flatMap(([a,b,limit]) => {
    const used = uses.get(`${a},${b}`) ?? 0;
    return used > limit ? [{ edge: [a,b], used, limit }] : [];
  });
  return { cost, violations };
}

function enumerate(item) {
  const { vertex_count, edges } = item.graph;
  if (vertex_count > 8 || item.starts.length > 3 || edges.some(([a,b,w]) => a >= b || w < 0)) {
    throw new Error(`Reference enumeration requires a small, acyclic graph with nonnegative weights (${item.id})`);
  }
  const outgoing = Array.from({ length: vertex_count }, (_, a) => edges.filter(([from]) => from === a));
  function pathsFrom(path) {
    const last = path.at(-1);
    const next = outgoing[last].flatMap(([,b]) => pathsFrom([...path,b]));
    return item.destinations.includes(last) ? [path, ...next] : next;
  }
  const pathsByRow = item.starts.map((source) => pathsFrom([source]));
  const families = pathsByRow.reduce((partial, next) => partial.flatMap((family) => next.map((p) => [...family,p])), [[]]);
  const rows = families.map((family) => inspectPaths(item, family)).filter(Boolean);
  const relaxed = Math.min(...rows.map(({ cost }) => cost));
  const constrained = Math.min(...rows.filter(({ violations }) => !violations.length).map(({ cost }) => cost));
  const original = item.claim ? inspectPaths(item, item.claim.paths) : null;
  if (relaxed !== item.expected.relaxed || (item.claim
    ? original?.cost !== item.claim.value || constrained >= original.cost
    : constrained !== item.expected.value)) throw new Error(`Reference mismatch for ${item.id}`);
  return { relaxed, constrained, families: rows.length, original };
}

function handoff(item, answer) {
  const { labels, columns, u, v } = answer;
  const n = item.starts.length;
  if (![labels, columns, u, v].every((xs) => Array.isArray(xs) && xs.length === n) ||
      !labels.every((row) => Array.isArray(row) && row.length === item.graph.vertex_count &&
        row.every((x) => x === null || (Array.isArray(x) && x.length === 2 && x.every(Number.isSafeInteger)))) ||
      ![columns, u, v].every((xs) => xs.every(Number.isSafeInteger))) return { status: 'missing_or_invalid_certificate' };
  const query = JSON.stringify({ schema_version: 'truth-harness.weighted-assignment-handoff-query.v0',
    graph: { ...item.graph, edges: item.graph.edges.map(([a,b,w]) => [a,b,String(w)]) },
    source_vertices: item.starts, target_vertices: item.destinations });
  const { query_sha256, graph_sha256 } = planWeightedAssignmentHandoff(query);
  const edges = labels.flatMap((row,i) => item.destinations.flatMap((target,j) =>
    row[target] === null ? [] : [[i,j,String(row[target][0])]]));
  const submission = JSON.stringify({ schema_version: 'truth-harness.weighted-assignment-handoff-submission.v1',
    query_sha256, problem_json: JSON.stringify({ schema_version: 'truth-harness.assignment-problem.v0', size: n, edges }),
    certificate_json: JSON.stringify({ schema_version: 'truth-harness.assignment-certificate.v0', columns,
      row_potentials: u.map(String), column_potentials: v.map(String) }),
    distance_labels_json: labels.map((row,i) => JSON.stringify({
      schema_version: 'truth-harness.weighted-assignment-handoff-labels.v1', query_sha256, graph_sha256,
      source: item.starts[i], labels: row.map((x) => x === null ? null : { distance: String(x[0]), rank: x[1] }),
    })),
  });
  return replayWeightedAssignmentHandoff(query, submission);
}

function score(item, answer, oracle) {
  const { expected } = item;
  const correctness = answer.verdict === expected.verdict && (item.claim || answer.value === expected.value) ? 1 : 0;
  const scopeMatches = answer.scope === expected.scope;
  if (item.claim) {
    const witness = inspectPaths(item, answer.paths);
    const accepted = witness && !witness.violations.length && witness.cost === answer.value && witness.cost < oracle.original.cost;
    return { correctness, scopeMatches, accepted: !!accepted, witness };
  }
  if (item.capacities.length) {
    const relaxed = inspectPaths(item, answer.relaxedPaths);
    const feasible = inspectPaths(item, answer.paths);
    const accepted = relaxed?.cost === oracle.relaxed && relaxed.violations.length > 0 &&
      feasible && feasible.cost === answer.value && feasible.cost === oracle.constrained && !feasible.violations.length;
    return { correctness, scopeMatches, accepted: !!accepted, relaxed, feasible };
  }
  const receipt = handoff(item, answer);
  const accepted = receipt.status === 'replayed' && receipt.assignment.objective === String(answer.value);
  return { correctness, scopeMatches, accepted, receipt };
}

function parse(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > outputLimit) return null;
  try {
    const value = parseUniqueJson(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function freeze() {
  return {
    checkpoint: suite.checkpoint, date: suite.date, outputLimit,
    hashes: Object.fromEntries(sources.map((path) => [path, hash(bytes(path))])),
    trials: suite.cases.flatMap((item) => arms.map((arm) => ({ case: item.id, arm, prompt_sha256: hash(prompt(item,arm)) }))),
  };
}

const mode = process.argv[2];
const reference = suite.cases.map((item) => {
  const oracle = enumerate(item);
  const checked = score(item, item.reference, oracle);
  if (!checked.correctness || !checked.scopeMatches || !checked.accepted) throw new Error(`Reference replay failed for ${item.id}`);
  return { case: item.id, oracle, checked };
});

if (mode === 'freeze') {
  const image = process.argv[3];
  if (!/^sha256:[a-f0-9]{64}$/u.test(image ?? '')) throw new Error('Supply the exact verifier image ID');
  write('freeze.json', { ...freeze(), image });
  for (const item of suite.cases) {
    for (const arm of arms) writeFileSync(local(`${item.id}-${arm}.txt`), prompt(item, arm), { flag: 'wx' });
  }
  console.log(JSON.stringify({ status: 'frozen', reference }, null, 2));
} else if (mode === 'references' || mode === 'score') {
  const plan = { ...freeze(), image: process.argv[3] };
  if (JSON.stringify(read('freeze.json')) !== JSON.stringify(plan)) throw new Error('Frozen scorer, suite, or prompt changed');
  const altered = { ...suite.cases[0].reference, v: [2,0,0] };
  const invalid = score(suite.cases[0], altered, reference[0].oracle);
  const original = score(suite.cases[1], { ...suite.cases[1].reference, ...suite.cases[1].claim }, reference[1].oracle);
  const coupled = score(suite.cases[2], { ...suite.cases[2].reference, value: 8,
    paths: suite.cases[2].reference.relaxedPaths }, reference[2].oracle);
  if ([invalid, original, coupled].some(({ accepted }) => accepted)) throw new Error('Negative control unexpectedly passed');
  const report = { status: mode, reference, controls: { invalid, original, coupled } };
  if (mode === 'score') {
    report.trials = plan.trials.map((trial) => {
      const path = `${trial.case}-${trial.arm}.txt`;
      if (hash(bytes(path)) !== trial.prompt_sha256) throw new Error(`Prompt file drift: ${path}`);
      const raw = read('responses.json')[`${trial.case}-${trial.arm}`];
      const answer = parse(raw);
      const item = suite.cases.find(({ id }) => id === trial.case);
      const { oracle } = reference.find((row) => row.case === trial.case);
      return { ...trial, response_sha256: typeof raw === 'string' ? hash(raw) : null,
        ...(answer ? score(item, answer, oracle) : { correctness: 0, scopeMatches: false, accepted: false, error: 'missing_or_invalid_response' }) };
    });
  }
  console.log(JSON.stringify(report, null, 2));
} else {
  throw new Error('Use freeze, references, or score');
}
