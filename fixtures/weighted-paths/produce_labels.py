"""Independent Dijkstra used only by the repository-owned fixture tests."""

import heapq
import json
import sys


def produce(graph):
    adjacency = [[] for _ in range(graph["vertex_count"])]
    for tail, head, weight in graph["edges"]:
        adjacency[tail].append((head, int(weight)))

    source = graph["source"]
    best = [None] * len(adjacency)
    best[source] = (0, 0)
    queue = [(0, 0, source)]
    while queue:
        distance, hops, tail = heapq.heappop(queue)
        if best[tail] != (distance, hops):
            continue
        for head, weight in adjacency[tail]:
            # Fewest hops breaks ties without relying on strictly positive weights.
            candidate = (distance + weight, hops + 1)
            if best[head] is None or candidate < best[head]:
                best[head] = candidate
                heapq.heappush(queue, (*candidate, head))

    labels = [None if item is None else {"distance": str(item[0]), "rank": item[1]} for item in best]
    return {"schema_version": "truth-harness.weighted-path-certificate.v0", **graph, "labels": labels}


if __name__ == "__main__":
    for line in sys.stdin.buffer:
        certificate = produce(json.loads(line))
        sys.stdout.buffer.write(json.dumps(certificate, separators=(",", ":")).encode("utf-8") + b"\n")
