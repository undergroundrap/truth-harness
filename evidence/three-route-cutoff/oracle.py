"""Independent topological joint frontier for three commodity DAG routes."""

import itertools
import json
import sys
from collections import Counter, defaultdict
from math import prod


def inputs(query):
    n = query["vertex_count"]
    targets = tuple(query["targets"])
    outgoing = [[[] for _ in range(n)] for _ in targets]
    for start, end, cost, mask in query["edges"]:
        for label, rows in enumerate(outgoing):
            if mask & (1 << label):
                rows[start].append((end, int(cost)))
    return n, targets, outgoing


def serial(independent, collisions, disjoint):
    def terms(row):
        return [[str(cost), str(count)] for cost, count in sorted(row.items())]

    return {
        "independent": terms(independent),
        "first_collision": [[vertex, mask, terms(row)]
                            for (vertex, mask), row in sorted(collisions.items())],
        "disjoint": terms(disjoint),
    }


def frontier(query, cutoff=None):
    n, targets, outgoing = inputs(query)
    sources = tuple(query["sources"])
    complete = (n, n, n)
    # Exact separate signed suffix minima, ignoring all intersections.
    suffix = [{n: 0} for _ in targets]
    steps = []
    for label, target in enumerate(targets):
        rows = outgoing[label]
        rows[target] = [(n, 0)]
        minimum = suffix[label]
        for vertex in reversed(range(n)):
            costs = [cost + minimum[end] for end, cost in rows[vertex] if end in minimum]
            if costs:
                minimum[vertex] = min(costs)
        steps.append([[(end, cost) for end, cost in edges if end in minimum] for edges in rows])
    independent, disjoint = Counter(), Counter()
    collisions = defaultdict(Counter)
    states = [{} for _ in range(n + 1)]
    work = dict(coefficient_updates=0, pruned_by_cost=0, peak_retained_states=0,
                peak_retained_coefficients=0, max_support=0,
                reachability_arc_checks=sum(len(row) for rows in outgoing for row in rows))
    if any(source not in row for source, row in zip(sources, suffix)):
        return {**serial(independent, collisions, disjoint), "work": work}
    live_states = live_coefficients = 1
    work.update(peak_retained_states=1, peak_retained_coefficients=1, max_support=1)
    states[min(sources)][(sources, None)] = Counter({0: 1})

    for vertex in range(n):
        while states[vertex]:
            (positions, event), row = states[vertex].popitem()
            live_states -= 1
            live_coefficients -= len(row)
            moving = [label for label, position in enumerate(positions) if position == vertex]
            if event is None and len(moving) > 1:
                event = (vertex, sum(1 << label for label in moving))
            for arcs in itertools.product(*(steps[label][vertex] for label in moving)):
                nxt = list(positions)
                delta = 0
                for label, (end, cost) in zip(moving, arcs):
                    nxt[label] = end
                    delta += cost
                next_positions = tuple(nxt)
                location = states[min(next_positions)]
                key = (next_positions, event)
                floor = sum(suffix[i][pos] for i, pos in enumerate(next_positions))
                for cost, count in row.items():
                    work["coefficient_updates"] += 1
                    new_cost = cost + delta
                    if cutoff is not None and new_cost + floor > cutoff:
                        work["pruned_by_cost"] += 1
                        continue
                    if key not in location:
                        location[key] = Counter()
                        live_states += 1
                    target = location[key]
                    if new_cost not in target:
                        live_coefficients += 1
                    target[new_cost] += count
                    work["peak_retained_states"] = max(work["peak_retained_states"], live_states)
                    work["peak_retained_coefficients"] = max(work["peak_retained_coefficients"], live_coefficients)
                    work["max_support"] = max(work["max_support"], len(target))

    for (positions, event), row in states[n].items():
        assert positions == complete
        independent.update(row)
        if event is None:
            disjoint.update(row)
        else:
            collisions[event].update(row)
    return {**serial(independent, collisions, disjoint), "work": work}


def exhaustive(query):
    _, targets, outgoing = inputs(query)

    def paths(rows, source, target):
        def walk(current, visited, cost):
            if current == target:
                yield frozenset(visited), cost
            else:
                for end, weight in rows[current]:
                    yield from walk(end, (*visited, end), cost + weight)

        return list(walk(source, (source,), 0))

    routes = [paths(rows, source, target)
              for rows, source, target in zip(outgoing, query["sources"], targets)]
    assert prod(map(len, routes)) <= 10_000
    independent, disjoint = Counter(), Counter()
    collisions = defaultdict(Counter)
    for triple in itertools.product(*routes):
        vertex_sets, costs = zip(*triple)
        total = sum(costs)
        independent[total] += 1
        shared = set().union(*(left & right for left, right in itertools.combinations(vertex_sets, 2)))
        if not shared:
            disjoint[total] += 1
        else:
            vertex = min(shared)
            mask = sum(1 << i for i, vertices in enumerate(vertex_sets) if vertex in vertices)
            collisions[(vertex, mask)][total] += 1
    return {**serial(independent, collisions, disjoint), "path_counts": list(map(len, routes))}


def evaluate(request):
    query = request["query"]
    cutoffs = request["cutoffs"]
    result = {"full": frontier(query), "cutoffs": [frontier(query, int(cap)) for cap in cutoffs]}
    if request.get("enumerate_paths"):
        result["exhaustive"] = exhaustive(query)
    return result


print(json.dumps([evaluate(request) for request in json.load(sys.stdin)]))
