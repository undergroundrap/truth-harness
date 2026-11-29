import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAssignmentCertificate } from "./assignment-certificate.mjs";
import { checkWeightedPathCertificate } from "./weighted-path-certificate.mjs";
import { planWeightedAssignmentHandoff, replayWeightedAssignmentHandoff } from "./weighted-assignment-handoff.mjs";

const file = name => fileURLToPath(new URL(`../fixtures/assignments/weighted-handoff-${name}.json`,import.meta.url));
const query = readFileSync(file("query"),"utf8"), graph = JSON.parse(query).graph;
const previous = readFileSync(file("submission"),"utf8");
const raw = readFileSync(file("submission-v1"),"utf8"), packet = JSON.parse(raw);
const json = JSON.stringify, bytes = Buffer.byteLength, cap = 65536;
const sha = raw => createHash("sha256").update(raw).digest("hex");
const replay = overrides => replayWeightedAssignmentHandoff(query,json({...packet,...overrides}));
const label = (distance,rank) => ({distance,rank});
const labelPacket = (plan,source,labels) => ({
  schema_version:"truth-harness.weighted-assignment-handoff-labels.v1",
  query_sha256:plan.query_sha256, graph_sha256:plan.graph_sha256, source, labels,
});
const request = (g,source,labels) => json({schema_version:"truth-harness.weighted-path-certificate.v0",...g,source,labels});
const problem = (size,edges) => json({schema_version:"truth-harness.assignment-problem.v0",size,edges});
const optimal = (columns,row_potentials,column_potentials) =>
  json({schema_version:"truth-harness.assignment-certificate.v0",columns,row_potentials,column_potentials});
const makeQuery = (graph,source_vertices,target_vertices) =>
  json({schema_version:"truth-harness.weighted-assignment-handoff-query.v0",graph,source_vertices,target_vertices});
function bundle(q,inputs,problem_json,certificate_json) {
  const plan = planWeightedAssignmentHandoff(q);
  expect(plan.status).toBe("ready");
  return {...packet,query_sha256:plan.query_sha256,
    distance_labels_json:inputs.map(([source,labels])=>json(labelPacket(plan,source,labels))),
    problem_json,certificate_json};
}

describe("graph-once weighted assignment submissions", () => {
  it("replays the public example with separate label and reconstructed-request hashes", () => {
    const v1 = replayWeightedAssignmentHandoff(query,raw), v0 = replayWeightedAssignmentHandoff(query,previous);
    expect(v1).toMatchObject({schema_version:"truth-harness.weighted-assignment-handoff-report.v1",
      status:"replayed",proof_checker_backed:false,submission_sha256:sha(raw),
      assignment:{objective:"7",lower_bound:"7",problem_sha256:sha(packet.problem_json),
        certificate_sha256:sha(packet.certificate_json)}});
    expect(v1.assignment).toEqual(v0.assignment);
    expect(v1.assignment_problem).toEqual(v0.assignment_problem);
    expect(v0).not.toHaveProperty("distance_inputs");
    for (const [i,text] of packet.distance_labels_json.entries()) {
      const {source,labels} = JSON.parse(text), rebuilt = request(graph,source,labels);
      expect(v1.distance_receipts[i]).toEqual(checkWeightedPathCertificate(rebuilt));
      expect(v1.distance_inputs[i]).toEqual({source,labels_sha256:sha(text),request_sha256:sha(rebuilt)});
      expect(v1.distance_inputs[i].labels_sha256).not.toBe(v1.distance_inputs[i].request_sha256);
    }
    expect(replayWeightedAssignmentHandoff(query,raw)).toEqual(v1);
  });

  it("keeps row order while hashing the original bytes of reordered and reformatted labels", () => {
    const texts = packet.distance_labels_json.map(text=>"  "+text+"\n");
    const result = replay({distance_labels_json:texts.slice().reverse()});
    expect(result.status).toBe("replayed");
    expect(result.distance_inputs.map(x=>x.source)).toEqual([0,1]);
    expect(result.distance_inputs.map(x=>x.labels_sha256)).toEqual(texts.map(sha));
    expect(result.distance_receipts).toEqual(replayWeightedAssignmentHandoff(query,raw).distance_receipts);
  });

  it("rejects stale outer or label bindings and duplicate or missing sources", () => {
    const [a,b] = packet.distance_labels_json;
    const x = JSON.parse(a), stale = "f".repeat(64);
    expect(replay({query_sha256:stale})).toMatchObject({status:"rejected",error:"query_digest_mismatch"});
    expect(replay({distance_labels_json:[json({...x,query_sha256:stale}),b]}))
      .toMatchObject({status:"rejected",error:"labels_query_digest_mismatch"});
    expect(replay({distance_labels_json:[json({...x,graph_sha256:stale}),b]}))
      .toMatchObject({status:"rejected",error:"labels_graph_digest_mismatch"});
    expect(replay({distance_labels_json:[a,a]})).toMatchObject({status:"rejected",error:"duplicate_distance_source"});
    expect(replay({distance_labels_json:[a]})).toMatchObject({status:"rejected",error:"distance_source_count_mismatch"});
  });

  it("rejects graph replacement, mixed schemas, duplicate members, and malformed labels", () => {
    const [a,b] = packet.distance_labels_json, x = JSON.parse(a);
    expect(replay({distance_requests_json:JSON.parse(previous).distance_requests_json}))
      .toMatchObject({status:"invalid",error:"invalid_submission"});
    for (const changed of [json({...x,graph}),a.replace('"source":0','"source":0,"source":0')]) {
      expect(replay({distance_labels_json:[changed,b]})).toMatchObject({status:"invalid",error:"invalid_distance_labels"});
    }
    x.labels[2].unrecognized = 0;
    expect(replay({distance_labels_json:[json(x),b]})).toMatchObject({status:"invalid",error:"invalid_distance_labels"});
    delete x.labels[2].unrecognized;
    x.labels[2].distance = "5";
    expect(replay({distance_labels_json:[json(x),b]})).toMatchObject({status:"rejected",
      error:"distance_certificate_rejected",distance_receipt:{failure:{condition:"edge_bound"}}});
  });

  it("does not coerce overflowing integers to null or serialize deeply nested invalid labels", () => {
    const [a,b] = packet.distance_labels_json;
    const overflowingInteger = "9".repeat(400);
    for (const bad of [overflowingInteger, "[".repeat(600)+"0"+"]".repeat(600),
      "[".repeat(6000)+"0"+"]".repeat(6000)]) {
      const result = replay({distance_labels_json:[a.replace("null",bad),b]});
      expect(result).toMatchObject({status:"invalid",error:"invalid_distance_labels"});
      expect(result).not.toHaveProperty("assignment");
    }
  });

  it("rejects the wrong downstream cost even when its standalone optimum still matches", () => {
    const p = JSON.parse(packet.problem_json);
    p.edges[1][2] = "6";
    const problem_json = json(p);
    expect(checkAssignmentCertificate(problem_json,packet.certificate_json)).toMatchObject({status:"accepted",objective:"7"});
    expect(replay({problem_json})).toMatchObject({status:"rejected",error:"assignment_problem_mismatch"});
  });

  it("preserves zero, exact large integer prices, unreachable pairs, and Hall receipts", () => {
    const high = "9007199254740993", g = {vertex_count:4,edges:[[0,2,"0"],[1,2,high]]};
    const q = makeQuery(g,[1,0],[3,2]);
    const inputs = [[0,[label("0",0),null,label("0",1),null]],[1,[null,label("0",0),label(high,1),null]]];
    const edges = [[0,1,high],[1,1,"0"]];
    const hall = json({schema_version:"truth-harness.assignment-infeasibility-certificate.v0",rows:[0,1]});
    const result = replayWeightedAssignmentHandoff(q,json(bundle(q,inputs,problem(2,edges),hall)));
    expect(result).toMatchObject({status:"replayed",assignment_problem:{edges},
      assignment:{conclusion:"infeasible",witness:{rows:[0,1],neighbor_columns:[1],deficiency:1}}});
    expect(result.distance_inputs.map(x=>x.source)).toEqual([1,0]);
  });

  it("replays a dense 18-by-18 instance without raising the V0 byte cap", () => {
    const size = 18, axis = Array.from({length:size},(_,i)=>i);
    const sources = axis.slice().reverse(), targets = axis.map(i=>size+(i+7)%size);
    const columns = axis.map(r=>(5*r+3)%size), u = axis.map(r=>String(r+1)), v = axis.map(()=>"0");
    const price = (r,c) => columns[r] === c ? u[r] : String(200+(r*17+c*13)%97);
    const edges = axis.flatMap(r=>axis.map(c=>[r,c,price(r,c)]));
    const g = {vertex_count:2*size,edges:edges.map(([r,c,w])=>[sources[r],targets[c],w])};
    const q = makeQuery(g,sources,targets);
    const inputs = sources.map((source,r)=>{
      const labels = Array(2*size).fill(null);
      labels[source] = label("0",0);
      for (const c of axis) labels[targets[c]] = label(price(r,c),1);
      return [source,labels];
    });
    const compact = bundle(q,inputs,problem(size,edges),optimal(columns,u,v));
    const legacy = json({schema_version:"truth-harness.weighted-assignment-handoff-submission.v0",
      query_sha256:sha(q),distance_requests_json:inputs.map(([s,l])=>request(g,s,l)),
      problem_json:compact.problem_json,certificate_json:compact.certificate_json});
    expect(bytes(legacy)).toBeGreaterThan(cap);
    expect(bytes(json(compact))).toBeLessThanOrEqual(cap);
    expect(replayWeightedAssignmentHandoff(q,legacy)).toMatchObject({status:"invalid",error:"invalid_submission"});
    expect(replayWeightedAssignmentHandoff(q,json(compact))).toMatchObject({
      status:"replayed",assignment_problem:{edges},assignment:{objective:"171",lower_bound:"171"},
    });
  });

  it("keeps outer and reconstructed checker requests bounded independently", () => {
    const pad = " ".repeat(cap-bytes(raw));
    expect(replayWeightedAssignmentHandoff(query,raw+pad).status).toBe("replayed");
    expect(replayWeightedAssignmentHandoff(query,raw+pad+" ")).toMatchObject({status:"invalid",error:"invalid_submission"});

    const high = "9".repeat(128), g = {vertex_count:2048,edges:Array.from({length:444},()=>[0,1,high])};
    const q = makeQuery(g,[0],[1]), labels=Array(g.vertex_count).fill(null);
    labels[0] = label("0",0);
    labels[1] = label(high,1);
    const compact=json(bundle(q,[[0,labels]],problem(1,[[0,0,high]]),optimal([0],[high],["0"])));
    expect(Math.max(bytes(q),bytes(compact))).toBeLessThanOrEqual(cap);
    expect(bytes(request(g,0,labels))).toBeGreaterThan(cap);
    const result=replayWeightedAssignmentHandoff(q,compact);
    expect(result).toMatchObject({status:"invalid",error:"reconstructed_distance_request_exceeds_byte_limit"});
    expect(result).not.toHaveProperty("assignment");
  });

  it("accepts byte-faithful compact fixtures from stdin as well as files", () => {
    const cli = fileURLToPath(new URL("./weighted-assignment-handoff.mjs",import.meta.url));
    const run = (path,input) => spawnSync(process.execPath,[cli,"replay",file("query"),path],
      {encoding:"utf8",input,timeout:7000,shell:false,windowsHide:true});
    const saved = run(file("submission-v1")), piped = run("-",raw);
    if (saved.error || piped.error) throw saved.error ?? piped.error;
    expect(saved.status,saved.stderr).toBe(0);
    expect(piped.status,piped.stderr).toBe(0);
    expect(piped.stdout).toBe(saved.stdout);
  });
});
