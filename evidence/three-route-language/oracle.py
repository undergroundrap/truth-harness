import itertools
import json
import sys
from collections import Counter, defaultdict


def route_paths(query, lane, *, accept=True):
    """Small exhaustive reference, with both physical and product traces."""
    dfa = query["automata"][lane]
    target = query["targets"][lane]
    letters = {symbol: column for column, symbol in enumerate(query["alphabet"])}
    outgoing = defaultdict(list)
    for u, v, cost, mask, symbol in query["edges"]:
        if mask & (1 << lane):
            outgoing[u].append((v, int(cost), letters[symbol]))

    def walk(vertex, state, path, trace, cost):
        path += (vertex,)
        trace += ((vertex, state),)
        if vertex == target:
            if not accept or state in dfa["accepting"]:
                yield path, trace, cost
            return
        for v, weight, column in outgoing[vertex]:
            if v <= target:
                after = dfa["transitions"][state][column]
                yield from walk(v, after, path, trace, cost + weight)

    return list(walk(query["sources"][lane], dfa["initial"], (), (), 0))


def spectra(query, *, accept=True):
    independent, disjoint, collisions = Counter(), Counter(), defaultdict(Counter)
    product_minimum = None
    collision_states = None
    for triple in itertools.product(*(route_paths(query, lane, accept=accept) for lane in range(3))):
        cost = sum(path[2] for path in triple)
        independent[cost] += 1
        occupants = defaultdict(int)
        product_vertices = []
        for lane, (vertices, product, _) in enumerate(triple):
            for vertex in vertices:
                occupants[vertex] |= 1 << lane
            product_vertices.extend(product)
        shared = sorted(vertex for vertex, mask in occupants.items() if mask.bit_count() > 1)
        if shared:
            vertex = shared[0]
            collisions[(vertex, occupants[vertex])][cost] += 1
        else:
            disjoint[cost] += 1
        if len(set(product_vertices)) == len(product_vertices):
            if product_minimum is None or cost < product_minimum:
                product_minimum = cost
                collision_states = [dict(path[1]).get(shared[0]) for path in triple] if shared else None

    def wire(row):
        return [[str(cost), str(count)] for cost, count in sorted(row.items())]

    return {"independent": wire(independent), "disjoint": wire(disjoint),
            "first_collision": [[v, mask, wire(row)] for (v, mask), row in sorted(collisions.items())],
            "product_minimum": str(product_minimum) if product_minimum is not None else None,
            "product_minimum_collision_states": collision_states}


if __name__ == "__main__":
    queries = json.load(sys.stdin)
    print(json.dumps([{"accepted": spectra(query), "language_disabled": spectra(query, accept=False)} for query in queries]))
