from collections import Counter, defaultdict
from itertools import product
import json
import sys


def lane_paths(seed, lane):
    start, target = seed["sources"][lane], seed["targets"][lane]
    outgoing = defaultdict(list)
    for u, v, cost, mask in seed["edges"]:
        if mask & (1 << lane):
            outgoing[u].append((v, int(cost)))

    def extend(vertices, spent):
        vertex = vertices[-1]
        if vertex == target:
            yield vertices, spent, int(len(vertices) == 2)
            return
        for dest, weight in outgoing[vertex]:
            if dest <= target:
                yield from extend(vertices + (dest,), spent + weight)

    return list(extend((start,), 0))


def compose(profiles, surcharges, offset, bridge_state, ceiling=None):
    frontier = Counter({(0, 0, 0, 0): 1})
    for surcharge in surcharges:
        pending = Counter()
        for (a, b, c, price), count in frontier.items():
            for (da, db, dc, delta), multiplier in profiles.items():
                pending[a + da, b + db, c + dc, price + delta + db * surcharge] += count * multiplier
        frontier = pending
    costs = Counter()
    for (*states, price), count in frontier.items():
        if (ceiling is None or price + offset <= ceiling) and all(
                (state + bridge_state[lane]) % 3 == 0 for lane, state in enumerate(states)):
            costs[price + offset] += count
    return [[str(cost), str(count)] for cost, count in sorted(costs.items())]


def run(request):
    base = request["seed"]
    times = request["block_count"]
    bridge_cost = sum(map(int, request["bridge_costs"])) * (times - 1)
    surcharges = list(map(int, request.get("second_lane_fallback_surcharges", [0] * times)))
    assert len(surcharges) == times
    ceiling = int(request["at_most"]) if "at_most" in request else None
    independent, feasible = Counter(), Counter()
    for local in product(*(lane_paths(base, lane) for lane in range(3))):
        cost = sum(result[1] for result in local)
        falls = tuple(result[2] for result in local)
        key = (*falls, cost)
        independent[key] += 1
        visits = [vertex for vertices, _, _ in local for vertex in vertices]
        if len(visits) == len(set(visits)):
            assert any(falls)
            feasible[key] += 1
    assert sum(independent.values()) == 27
    assert sum(feasible.values()) == 13
    return {"one_block_independent": sum(independent.values()), "one_block_feasible": sum(feasible.values()),
            "independent": compose(independent, surcharges, bridge_cost, request["bridge_state"], ceiling),
            "disjoint": compose(feasible, surcharges, bridge_cost, request["bridge_state"], ceiling)}


if __name__ == "__main__":
    print(json.dumps([run(request) for request in json.load(sys.stdin)]))
