import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";
import { planWeightedAssignmentHandoff, replayWeightedAssignmentHandoff } from "./weighted-assignment-handoff.mjs";

const path = name => fileURLToPath(new URL(`../fixtures/assignments/weighted-handoff-${name}.json`,import.meta.url));
const query = readFileSync(path("query"),"utf8"), original = readFileSync(path("submission"),"utf8");
const model = JSON.parse(query), packet = JSON.parse(original);
const sha = raw => createHash("sha256").update(raw).digest("hex");
const label = (distance,rank) => ({distance,rank});
const request = (graph,source,labels) => JSON.stringify({
  schema_version: "truth-harness.weighted-path-certificate.v0", ...graph, source, labels,
});
const replay = overrides => replayWeightedAssignmentHandoff(query, JSON.stringify({ ...packet,...overrides }));
const submit = (q,requests,edges,certificate) => replayWeightedAssignmentHandoff(q, JSON.stringify({
  ...packet, query_sha256: sha(q), distance_requests_json: requests,
  problem_json: JSON.stringify({ schema_version: "truth-harness.assignment-problem.v0",size:JSON.parse(q).source_vertices.length,edges }),
  certificate_json: JSON.stringify(certificate),
}));

describe("weighted paths to assignment handoff", () => {
  it("replays original bytes and exposes the independently derived prices", () => {
    const plan = planWeightedAssignmentHandoff(query);
    expect(plan).toMatchObject({ status: "ready", query_sha256: sha(query), proof_checker_backed: false,
      source_vertices: [0,1], target_vertices: [2,3], distance_request_count: 2, packet_byte_limit: 65536 });
    const result = replayWeightedAssignmentHandoff(query,original);
    expect(result).toMatchObject({ status: "replayed", query_sha256: plan.query_sha256, graph_sha256: plan.graph_sha256,
      submission_sha256: sha(original), proof_checker_backed: false,
      assignment_problem: { size: 2, edges: [[0,0,"4"],[0,1,"5"],[1,0,"3"],[1,1,"3"]] },
      assignment: { status: "accepted", objective: "7", lower_bound: "7",
        problem_sha256: sha(packet.problem_json), certificate_sha256: sha(packet.certificate_json) },
    });
    expect(result.derived_problem_sha256).toBe(sha(JSON.stringify(result.assignment_problem)));
    expect(result.distance_receipts.map(r => r.request_sha256)).toEqual(packet.distance_requests_json.map(sha));
    expect(replayWeightedAssignmentHandoff(query,original)).toEqual(result);
  });

  it("allows edge and evidence reordering, keeps original hashes, and preserves semantic query order", () => {
    const requests = packet.distance_requests_json.map(raw => {
      const x = JSON.parse(raw);
      return JSON.stringify({ ...x,edges:x.edges.reverse() },null,2);
    });
    const x = JSON.parse(packet.problem_json);
    const problem_json = JSON.stringify({ ...x,edges:x.edges.reverse() },null,2);
    const result = replay({ distance_requests_json: requests.slice().reverse(), problem_json });
    expect(result).toMatchObject({ status: "replayed", assignment: { problem_sha256: sha(problem_json) } });
    expect(result.distance_receipts.map(d => d.request_sha256)).toEqual(requests.map(sha));
    const queryRaw = JSON.stringify({ ...model, graph: { ...model.graph,edges:model.graph.edges.slice().reverse() } });
    expect(planWeightedAssignmentHandoff(queryRaw).graph_sha256).toBe(result.graph_sha256);
    expect(replayWeightedAssignmentHandoff(queryRaw,original)).toMatchObject({ error: "query_digest_mismatch" });
  });

  it("derives rows and columns from the query order, not the vertex numbers", () => {
    const q = JSON.stringify({...model, source_vertices:[1,0], target_vertices:[3,2]});
    const edges = [[0,0,"3"],[0,1,"3"],[1,0,"5"],[1,1,"4"]];
    const cert = {...JSON.parse(packet.certificate_json),row_potentials:["3","4"]};
    const result = submit(q,packet.distance_requests_json,edges,cert);
    expect(result).toMatchObject({status:"replayed",assignment_problem:{edges},assignment:{objective:"7"}});
    expect(result.distance_receipts.map(r => r.source)).toEqual([1,0]);
    expect(replayWeightedAssignmentHandoff(q,JSON.stringify({...packet,query_sha256:sha(q)})))
      .toMatchObject({status:"rejected",error:"assignment_problem_mismatch"});
  });

  it("rejects a differently priced or incomplete downstream model even when the old optimum is still accepted", () => {
    const x = JSON.parse(packet.problem_json);
    for (const edges of [x.edges.map(e => e[0] === 0 && e[1] === 1 ? [0,1,"6"] : e),
      x.edges.filter(e => e[0] !== 0 || e[1] !== 1)]) {
      const problem_json = JSON.stringify({ ...x,edges });
      expect(checkAssignmentCertificate(problem_json,packet.certificate_json)).toMatchObject({status:"accepted",objective:"7"});
      const result = replay({ problem_json });
      expect(result).toMatchObject({status:"rejected",error:"assignment_problem_mismatch",problem_sha256:sha(problem_json)});
      expect(result).not.toHaveProperty("assignment");
    }
  });

  it("rejects valid receipts from different graphs including changed edge multiplicity", () => {
    const [a,b] = packet.distance_requests_json;
    const x = JSON.parse(a);
    for (const edges of [x.edges.filter(e => e[0] !== 0 || e[1] !== 3), [...x.edges,x.edges[0]]]) {
      const changed = JSON.stringify({ ...x,edges });
      expect(checkWeightedPathCertificate(changed).status).toBe("accepted");
      expect(replay({distance_requests_json:[changed,b]})).toMatchObject({status:"rejected",error:"distance_graph_mismatch",source:0});
    }
  });

  it("rejects duplicate, missing, or unrelated sources even with individually valid certificates", () => {
    const [a] = packet.distance_requests_json;
    const wrong = request(model.graph,3,[null,null,null,label("0",0)]);
    expect(checkWeightedPathCertificate(wrong).status).toBe("accepted");
    for (const [distance_requests_json,error] of [
      [[a,a],"duplicate_distance_source"], [[a],"distance_source_count_mismatch"], [[a,wrong],"unexpected_distance_source"],
    ]) expect(replay({distance_requests_json})).toMatchObject({ status: "rejected",error });
  });

  it("rejects invalid distance and downstream evidence instead of substituting a certificate", () => {
    const [a,b] = packet.distance_requests_json;
    const x = JSON.parse(a); x.labels[3].distance = "6";
    expect(replay({distance_requests_json:[JSON.stringify(x),b]})).toMatchObject({
      status:"rejected",error:"distance_certificate_rejected",distance_receipt:{failure:{condition:"edge_bound"}},
    });
    expect(replay({distance_requests_json:[a.replace('"source":0','"source":0,"source":0'),b]}))
      .toMatchObject({status:"invalid",error:"invalid_distance_request"});
    expect(replay({problem_json:'{"size":1,"size":2}'})).toMatchObject({status:"invalid",error:"invalid_assignment_problem"});
    const cert = JSON.parse(packet.certificate_json);
    expect(replay({certificate_json:JSON.stringify({...cert,row_potentials:["6","3"]})}))
      .toMatchObject({status:"rejected",error:"assignment_certificate_not_accepted",assignment:{status:"rejected"}});
  });

  it("classifies repeated row-column pairs as invalid like the assignment checker", () => {
    const x = JSON.parse(packet.problem_json);
    const problem_json = JSON.stringify({...x,edges:[...x.edges,x.edges[0]]});
    expect(checkAssignmentCertificate(problem_json,packet.certificate_json)).toMatchObject({status:"invalid",error:"duplicate_edge"});
    expect(replay({problem_json})).toMatchObject({status:"invalid",error:"invalid_assignment_problem"});
  });

  it("treats unreachable pairs as forbidden and replays a Hall certificate without dropping the zero price", () => {
    const graph = {vertex_count:4,edges:[[0,2,"0"],[1,2,"6"]]};
    const q = JSON.stringify({...model,graph});
    const requests = [request(graph,0,[label("0",0),null,label("0",1),null]),
      request(graph,1,[null,label("0",0),label("6",1),null])];
    const cert = {schema_version:"truth-harness.assignment-infeasibility-certificate.v0",rows:[0,1]};
    const edges = [[0,0,"0"],[1,0,"6"]];
    expect(submit(q,requests,edges,cert)).toMatchObject({status:"replayed",assignment_problem:{edges},
      assignment:{conclusion:"infeasible",witness:{rows:[0,1],neighbor_columns:[0],deficiency:1}}});
    expect(submit(q,requests,[...edges,[0,1,"0"]],cert)).toMatchObject({error:"assignment_problem_mismatch"});
  });

  it("preserves large integer prices and allows the start to be its own target", () => {
    const cost = "9007199254740993", graph = {vertex_count:2,edges:[[0,1,cost]]};
    const requests = [request(graph,0,[label("0",0),label(cost,1)])];
    for (const [target,value] of [[1,cost],[0,"0"]]) {
      const q = JSON.stringify({...model,graph,source_vertices:[0],target_vertices:[target]});
      const cert = {schema_version:"truth-harness.assignment-certificate.v0",columns:[0],
        row_potentials:[value],column_potentials:["0"]};
      expect(submit(q,requests,[[0,0,value]],cert)).toMatchObject({status:"replayed",assignment:{objective:value,lower_bound:value}});
    }
  });

  it("keeps packet limits and rejects invalid model shapes and dimensions", () => {
    for (const invalid of [{...model,source_vertices:[0,0]}, {...model,target_vertices:[2,2]},
      {...model,target_vertices:[2]}, {...model,source_vertices:[0,4]},
      {...model,graph:{...model.graph,edges:[[0,4,"0"]]}}, {...model,graph:{...model.graph,edges:[[0,2,"-1"]]}},
      {...model,graph:{...model.graph,constructor:"surplus"}}, {...model,schema_version:"unrecognized"}]) {
      expect(planWeightedAssignmentHandoff(JSON.stringify(invalid))).toMatchObject({status:"invalid"});
    }
    const pad = " ".repeat(65536 - Buffer.byteLength(original));
    expect(replayWeightedAssignmentHandoff(query,original+pad).status).toBe("replayed");
    expect(replayWeightedAssignmentHandoff(query,original+pad+" ")).toMatchObject({status:"invalid",error:"invalid_submission"});
  });
});

const cli = fileURLToPath(new URL("./weighted-assignment-handoff.mjs",import.meta.url));
function run(args,input) {
  const r = spawnSync(process.execPath,[cli,...args],{ encoding:"utf8",input,timeout:7000,shell:false,windowsHide:true });
  if (r.error) throw r.error;
  return r;
}

it("supports plan and byte-faithful replay from files or stdin", () => {
  expect(run(["plan",path("query")]).status).toBe(0);
  const saved = run(["replay",path("query"),path("submission")]);
  expect(saved.status,saved.stderr).toBe(0);
  expect(run(["replay",path("query"),"-"],original).stdout).toBe(saved.stdout);
  expect(run(["replay","-",path("submission")],query).stdout).toBe(saved.stdout);
});

it("distinguishes rejection from invalid arguments and encoding", () => {
  const duplicate = JSON.stringify({...packet,distance_requests_json:[packet.distance_requests_json[0],packet.distance_requests_json[0]]});
  expect(run(["replay",path("query"),"-"],duplicate).status).toBe(1);
  const x = JSON.parse(packet.problem_json);
  const repeatedPair = JSON.stringify({...packet,problem_json:JSON.stringify({...x,edges:[...x.edges,x.edges[0]]})});
  expect(run(["replay",path("query"),"-"],repeatedPair).status).toBe(2);
  expect(run(["replay","-","-"],query).status).toBe(2);
  expect(run(["plan","-"],Buffer.from([0xff])).status).toBe(2);
});
