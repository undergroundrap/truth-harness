#!/usr/bin/env python3
import collections
import hashlib
import itertools
import json
import pathlib
import runpy
import sys


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def delta(left, right):
    return tuple(a - b for a, b in zip(left, right, strict=True))


def main():
    upstream, scope_file, witness_file = map(pathlib.Path, sys.argv[1:])
    pins_file = pathlib.Path(__file__).with_name("g449") / "upstream.json"
    pins = json.loads(pins_file.read_text(encoding="utf8"))["sha256"]
    for name in ("build.py", "G449.k21"):
        assert sha256((upstream / name).read_bytes()) == pins[name]
    author = runpy.run_path(str(upstream / "build.py"))
    multiply, conjugate = author["mul"], author["conj"]
    denominator, points, _ = author["load"](upstream / "G449.k21")
    point_set = {tuple(point) for point in points}
    assert len(points) == len(point_set) == 449 and denominator == 49

    one = [denominator**2] + [0] * 11

    def unit(left, right):
        difference = delta(left, right)
        return multiply(difference, conjugate(difference)) == one

    degrees = [0] * len(points)
    directions = set()
    edges = []
    for u, v in itertools.combinations(range(len(points)), 2):
        if unit(points[u], points[v]):
            edges.append((u, v))
            degrees[u] += 1
            degrees[v] += 1
            diff = delta(points[u], points[v])
            directions.update((diff, tuple(-coordinate for coordinate in diff)))
    assert len(edges) == 2198

    proposals = collections.Counter()
    for point, move in itertools.product(points, directions):
        inserted = tuple(a + b for a, b in zip(point, move, strict=True))
        if inserted not in point_set:
            proposals[inserted] += 1
    degree_order = sorted(range(len(points)), key=lambda v: (degrees[v], v))
    insertions = []
    for point, direction_neighbors in sorted(proposals.items(), key=lambda item: (-item[1], item[0]))[:12]:
        neighbors = [v for v, original in enumerate(points) if unit(point, original)]
        nearby = set(neighbors)
        pool = [v for v in degree_order if v in nearby][:4] + [v for v in degree_order if v not in nearby][:4]
        assert len(pool) == 8 and len(neighbors) >= direction_neighbors
        insertions.append({"point": list(map(str, point)), "directionNeighbors": direction_neighbors,
                           "neighbors": neighbors, "pool": pool})

    scope = json.loads(scope_file.read_text(encoding="utf8"))
    assert scope["directions"] == len(directions) == 98
    assert scope["possibleInsertions"] == len(proposals) == 28882
    assert scope["insertions"] == insertions
    deletions = [list(itertools.combinations(item["pool"], 3)) for item in insertions]
    cases = [{"insertion": i, "remove": sorted(triples[j])}
             for j in range(56) for i, triples in enumerate(deletions)]
    cases_hash = sha256(json.dumps(cases, separators=(",", ":")).encode("ascii"))
    assert cases_hash == scope["orderedCasesSha256"]

    raw_witnesses = witness_file.read_bytes()
    evidence = json.loads(raw_witnesses)
    assert evidence["orderedCasesSha256"] == cases_hash
    witnesses = evidence["witnesses"]
    assert len(cases) == len(witnesses) == scope["scheduledCases"] == 672

    def check_coloring(index, entry):
        assert entry["index"] == index, "witness index does not match the case order"
        edit = cases[index]
        removed = set(edit["remove"])
        labels = [v for v in range(len(points)) if v not in removed]
        colors = entry["witness"]
        assert isinstance(colors, str) and len(colors) == 447 and set(colors) <= set("0123")
        original_colors = dict(zip(labels, colors[:-1], strict=True))
        active_edges = [(u, v) for u, v in edges if u not in removed and v not in removed]
        new_edges = [v for v in insertions[edit["insertion"]]["neighbors"] if v not in removed]
        assert all(original_colors[u] != original_colors[v] for u, v in active_edges), "monochromatic retained edge"
        assert all(original_colors[u] != colors[-1] for u in new_edges), "monochromatic inserted edge"
        return len(active_edges) + len(new_edges)

    checked_edges = sum(check_coloring(index, entry) for index, entry in enumerate(witnesses))
    removed = set(cases[0]["remove"])
    labels = [v for v in range(len(points)) if v not in removed]
    u, v = next((u, v) for u, v in edges if u not in removed and v not in removed)
    colors = list(witnesses[0]["witness"])
    colors[labels.index(v)] = colors[labels.index(u)]
    try:
        check_coloring(0, {"index": 0, "witness": "".join(colors)})
    except AssertionError as error:
        assert str(error) == "monochromatic retained edge"
    else:
        raise AssertionError("the changed coloring passed")

    result = {"status": "replayed", "key": "graph-coloring-neighborhood/g449-672-edits",
              "orderedCasesSha256": cases_hash, "witnessesSha256": sha256(raw_witnesses),
              "originalPointPairs": len(points) * (len(points) - 1) // 2,
              "insertionPointPairs": len(points) * len(insertions), "checkedEdgesAcrossEdits": checked_edges,
              "properFourColorings": len(witnesses), "changedColorRejected": True}
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("This replay requires Python assertions")
    main()
