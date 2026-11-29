import { createHash } from "node:crypto";
import { z } from "zod";
import { readLayeredRoutingInput } from "./layered-routing-certificate.mjs";

const maxDepth = 8;
const maxNodes = 127;
const coordinate = z.number().int().nonnegative();
const splitSchema = z.tuple([coordinate, coordinate, coordinate]);
const policySchema = z.strictObject({
  schema_version: z.literal("truth-harness.layered-routing-vertex-splits.v0"),
  query_sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  tree: z.array(splitSchema.nullable()).min(1).max(maxNodes)
});

export function readVertexSplitPolicy(raw, query, queryDigest) {
  const packet = readLayeredRoutingInput(raw, policySchema);
  if (!packet) return { error: "invalid_vertex_split_shape" };
  const vertex_split_sha256 = createHash("sha256").update(raw).digest("hex");
  const reject = failure => ({ vertex_split_sha256, failure });
  if (packet.query_sha256 !== queryDigest) return reject({ condition: "split_query_digest_mismatch" });

  const pending = [0];
  for (const [index, node] of packet.tree.entries()) {
    const depth = pending.pop();
    if (depth === undefined) return reject({ condition: "extra_split_branch", index });
    if (node === null) continue;
    if (depth === maxDepth) return reject({ condition: "split_depth_limit", index });
    const [layer, vertex, label] = node;
    if (layer === 0 || layer >= query.widths.length - 1) {
      return reject({ condition: "split_interior_layer", index });
    }
    if (vertex >= query.widths[layer] || label >= query.sources.length) {
      return reject({ condition: "split_vertex_or_label", index });
    }
    pending.push(depth + 1, depth + 1);
  }
  if (pending.length) return reject({ condition: "missing_split_branch", count: pending.length });
  return { vertex_split_sha256, tree: packet.tree };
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
