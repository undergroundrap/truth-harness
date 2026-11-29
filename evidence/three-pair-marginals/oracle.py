"""Independent enumeration of the small commodity-restricted DAG path tuples."""
from collections import Counter, defaultdict
from itertools import product
import json
import sys

task = json.load(sys.stdin)
def paths(edges, source, target):
    adj = defaultdict(list)
    for a, b, cost in edges:
        assert a < b
        adj[a].append((b, int(cost)))
    def visit(place, route, cost):
        if place == target:
            return [(route, cost)]
        return [item for dest, weight in sorted(adj[place])
                for item in visit(dest, route + (dest,), cost + weight)]
    return visit(source, (source,), 0)

sources, targets, masks = task["sources"], task["targets"], task["masks"]
choices = []
for labels, graph, source, target in zip(task["chosen"], masks, sources, targets):
    found = dict(paths(graph, source, target))
    ordered = [tuple(route) for route in labels]
    assert set(found) == set(ordered)
    choices.append([(route, found[route]) for route in ordered])
triples, costs = [], Counter()
for candidate in product(*[range(len(paths)) for paths in choices]):
    chosen = [choices[i][index] for i, index in enumerate(candidate)]
    nodes = [set(route) for route, _ in chosen]
    if any(nodes[a] & nodes[b] for a, b in [(0, 1), (0, 2), (1, 2)]):
        continue
    triples.append(list(candidate))
    costs[sum(cost for _, cost in chosen)] += 1
union = [arc for graph in masks for arc in graph]
counted = [len(paths(union, source, target)) for source, target in zip(sources, targets)]
below = sum(count for cost, count in costs.items() if cost <= int(task["cutoff"]))
print(json.dumps({"triples": triples, "cost_spectrum": [[str(c), str(k)] for c, k in sorted(costs.items())],
                  "restricted_paths": list(map(len, choices)), "unrestricted_paths": counted, "below_cutoff": below}))
