import { createHash } from "node:crypto";
import { z } from "zod";
import { readLayeredRoutingInput } from "./layered-routing-certificate.mjs";
import { endpointReachability } from "./layered-route-reachability.mjs";

const maxDepth = 8;
const maxNodes = 127;
const coordinate = z.number().int().nonnegative();
const splitSchema = z.tuple([coordinate, coordinate, coordinate]);
const treeSchema = z.array(splitSchema.nullable()).min(1).max(maxNodes);
const queryDigestSchema = z.string().regex(/^[0-9a-f]{64}$/u);
const singleTreeSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-vertex-splits.v0"),
  query_sha256: queryDigestSchema,
  tree: treeSchema
});
const segmentedTreeSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-segmented-splits.v0"),
  query_sha256: queryDigestSchema,
  cuts: z.array(coordinate).min(1).max(30),
  trees: z.array(treeSchema).min(2).max(31)
});
const interfaceTableSchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-separator-table.v0"),
  query_sha256: queryDigestSchema,
  cuts: z.array(coordinate).min(1).max(30),
  matrices: z.array(z.array(treeSchema).max(maxNodes)).min(2).max(31)
});
const policySchema = z.discriminatedUnion("schema_version", [singleTreeSchema, segmentedTreeSchema, interfaceTableSchema]);

function validateTree(tree, widths, count) {
  const pending = [0];
  for (const [index, node] of tree.entries()) {
    const depth = pending.pop();
    if (depth === undefined) return { condition: "extra_split_branch", index };
    if (node === null) continue;
    if (depth === maxDepth) return { condition: "split_depth_limit", index };
    const [layer, vertex, label] = node;
    if (layer === 0 || layer >= widths.length - 1) return { condition: "split_interior_layer", index };
    if (vertex >= widths[layer] || label >= count) return { condition: "split_vertex_or_label", index };
    pending.push(depth + 1, depth + 1);
  }
  if (pending.length) return { condition: "missing_split_branch", count: pending.length };
}

function cutsFailure(cuts, widths) {
  let previous = 0;
  for (const layer of cuts) {
    if (layer === 0 || layer >= widths.length - 1) return { condition: "split_interior_cut", layer };
    if (layer <= previous) return { condition: "split_cut_order", layer };
    previous = layer;
  }
}

function cutCandidates(query, cuts) {
  const { transitions, sources, targets } = query;
  const profiles = sources.map((source, label) => endpointReachability(transitions, source, targets[label]));
  return cuts.map(layer => profiles.map(({ forward, backward }) =>
    [...forward[layer]].filter(vertex => backward[layer].has(vertex)).sort((a, b) => a - b)));
}

function readSegments(query, cuts, trees) {
  if (trees.length !== cuts.length + 1) return { failure: { condition: "split_segment_count" } };
  if (trees.reduce((sum, tree) => sum + tree.length, 0) > maxNodes) {
    return { failure: { condition: "split_node_budget" } };
  }
  const { widths, sources, targets } = query;
  const invalid = cutsFailure(cuts, widths);
  if (invalid) return { failure: invalid };
  const candidates = cutCandidates(query, cuts);
  const boundaries = [{ layer: 0, positions: sources }];
  for (const [index, layer] of cuts.entries()) {
    const positions = [];
    for (const [label, possible] of candidates[index].entries()) {
      if (possible.length !== 1) return { failure: { condition: "split_cut_not_forced", layer, label, possible } };
      positions.push(possible[0]);
    }
    if (new Set(positions).size !== positions.length) {
      return { failure: { condition: "split_cut_collision", layer, positions } };
    }
    boundaries.push({ layer, positions });
  }
  boundaries.push({ layer: widths.length - 1, positions: targets });
  for (const [part, tree] of trees.entries()) {
    const localWidths = widths.slice(boundaries[part].layer, boundaries[part + 1].layer + 1);
    const failure = validateTree(tree, localWidths, sources.length);
    if (failure) return { failure: { ...failure, segment: part } };
  }
  return { boundaries, trees };
}

function distinctAssignments(candidates) {
  let assignments = [[]];
  for (const positions of candidates) {
    assignments = assignments.flatMap(prefix =>
      positions.filter(position => !prefix.includes(position)).map(position => [...prefix, position]));
  }
  return assignments;
}

function readInterfaceTables(query, cuts, matrices) {
  if (matrices.length !== cuts.length + 1) return { failure: { condition: "split_segment_count" } };
  const nodes = matrices.flat().reduce((sum, tree) => sum + tree.length, 0);
  if (nodes > maxNodes) return { failure: { condition: "split_node_budget" } };
  const { widths, sources, targets } = query;
  const invalid = cutsFailure(cuts, widths);
  if (invalid) return { failure: invalid };

  const candidates = cutCandidates(query, cuts);
  const interfaces = [
    { layer: 0, states: [sources] },
    ...cuts.map((layer, index) => ({ layer, states: distinctAssignments(candidates[index]) })),
    { layer: widths.length - 1, states: [targets] }
  ];
  for (const [segment, table] of matrices.entries()) {
    const from = interfaces[segment];
    const to = interfaces[segment + 1];
    const expected = from.states.length * to.states.length;
    if (table.length !== expected) {
      return { failure: { condition: "split_interface_matrix_size", segment, expected, found: table.length } };
    }
    const localWidths = widths.slice(from.layer, to.layer + 1);
    for (const [pair, tree] of table.entries()) {
      const failure = validateTree(tree, localWidths, sources.length);
      if (failure) return { failure: { ...failure, segment, pair } };
    }
  }
  return { interfaces, matrices };
}

export function readVertexSplitPolicy(raw, query, queryDigest) {
  const packet = readLayeredRoutingInput(raw, policySchema);
  if (!packet) return { error: "invalid_vertex_split_shape" };
  const vertex_split_sha256 = createHash("sha256").update(raw).digest("hex");
  if (packet.query_sha256 !== queryDigest) {
    return { vertex_split_sha256, failure: { condition: "split_query_digest_mismatch" } };
  }
  if ("tree" in packet) {
    const failure = validateTree(packet.tree, query.widths, query.sources.length);
    return failure ? { vertex_split_sha256, failure } : { vertex_split_sha256, tree: packet.tree };
  }
  if ("matrices" in packet) {
    return { vertex_split_sha256, ...readInterfaceTables(query, packet.cuts, packet.matrices) };
  }
  return { vertex_split_sha256, ...readSegments(query, packet.cuts, packet.trees) };
}

function branchByArrival(masks, node, visits) {
  const [layer, vertex, label] = node;
  const bit = 1 << vertex;
  return masks.map((byLayer, other) => {
    if (!visits && other !== label) return byLayer;
    const constrained = byLayer.slice();
    constrained[layer] &= visits && other === label ? bit : ~bit;
    return constrained;
  });
}

export function evaluateVertexSplitLeaves(query, tree, evaluateLeaf) {
  const leaves = [];
  let index = 0;
  const all = query.sources.map(() => query.widths.map(width => (1 << width) - 1));
  const descend = masks => {
    const node = tree[index++];
    if (node === null) {
      leaves.push(evaluateLeaf(masks));
      return;
    }
    descend(branchByArrival(masks, node, true));
    descend(branchByArrival(masks, node, false));
  };
  descend(all);
  return leaves;
}
