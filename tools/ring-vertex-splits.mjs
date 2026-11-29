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
const policySchema = z.discriminatedUnion("schema_version", [singleTreeSchema, segmentedTreeSchema]);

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

function readSegments(query, cuts, trees) {
  if (trees.length !== cuts.length + 1) return { failure: { condition: "split_segment_count" } };
  if (trees.reduce((sum, tree) => sum + tree.length, 0) > maxNodes) {
    return { failure: { condition: "split_node_budget" } };
  }
  const { widths, sources, targets, transitions } = query;
  let previous = 0;
  for (const layer of cuts) {
    if (layer === 0 || layer >= widths.length - 1) return { failure: { condition: "split_interior_cut", layer } };
    if (layer <= previous) return { failure: { condition: "split_cut_order", layer } };
    previous = layer;
  }

  const profiles = sources.map((source, label) => endpointReachability(transitions, source, targets[label]));
  const boundaries = [{ layer: 0, positions: sources }];
  for (const layer of cuts) {
    const positions = [];
    for (const [label, { forward, backward }] of profiles.entries()) {
      const possible = [...forward[layer]].filter(vertex => backward[layer].has(vertex)).sort((a, b) => a - b);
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
