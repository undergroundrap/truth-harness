import itertools
import json
import pathlib
import runpy
import sys


def main():
    original, output = map(pathlib.Path, sys.argv[1:])
    here = pathlib.Path(__file__).parent
    helpers = runpy.run_path(str(here / "prepare-certificate.py"))
    sha, dimacs, line = (helpers[name] for name in ("sha", "dimacs", "line"))
    raw_plan = (here / "normalized-plan.json").read_bytes()
    plan = json.loads(raw_plan)
    raw = original.read_bytes()
    assert sha(raw) == plan["baseSha256"]
    header, *rows = raw.decode("ascii").splitlines()
    assert header == "p cnf 1760 8839"
    variables, vertices = 1760, 440
    base = [list(map(int, row.split()))[:-1] for row in rows]
    assert dimacs(variables, base) == raw
    anchor_ids = {row[0] for row in base[-3:]}
    assert anchor_ids == {453, 1074, 1391}
    anchors = {(lit - 1) // 4 for lit in anchor_ids}

    exclusions = []
    trace = []
    bad_trace = None
    for v in range(vertices):
        colors = [4 * v + color + 1 for color in range(4)]
        assert base[v] == colors
        for first, other in itertools.combinations(colors, 2):
            pivot, remaining = (other, first) if first in anchor_ids else (first, other)
            clause = [-pivot, -remaining]
            exclusions.append(clause)
            identity = len(base) + len(exclusions)
            proof_row = line([identity, *clause, 0, -v - 1, 0])
            if first in anchor_ids and bad_trace is None:
                bad_trace = "".join(trace) + line([identity, -first, -other, 0, -v - 1, 0])
            trace.append(proof_row)
    assert bad_trace is not None
    normalized = base + exclusions
    normalized_raw = dimacs(variables, normalized)
    propagate = helpers["unit_propagator"](variables, normalized)
    root = propagate([])
    assert root is not None
    root_fixed = sum(value != 0 for value in root)
    best = None
    for vertex in range(vertices):
        colors = base[vertex]
        if vertex in anchors or any(root[lit] for lit in colors):
            continue
        closures = [propagate([lit]) for lit in colors]
        if any(closure is None for closure in closures):
            continue
        gains = [sum(value != 0 for value in closure) - root_fixed for closure in closures]
        rank = (min(gains), sum(gains), -vertex)
        if best is None or rank > best[0]:
            best = (rank, vertex, colors, gains)
    assert best is not None
    _, vertex, colors, gains = best
    leaves = {f"color{i}.cnf": dimacs(variables, normalized + [[lit]]) for i, lit in enumerate(colors)}
    blockers = [[-lit] for lit in colors]
    artifacts = {"original.cnf": raw, "unsplit.cnf": normalized_raw,
                 "normalize.lrat": "".join(trace).encode("ascii"),
                 "bad-anchor-pivot.lrat": bad_trace.encode("ascii"),
                 "coverage.cnf": dimacs(variables, [colors, *blockers]),
                 "coverage-missing.cnf": dimacs(variables, [colors, *blockers[:-1]]),
                 "coverage.lrat": line([6, 0, 2, 3, 4, 5, 1, 0]).encode("ascii"), **leaves}
    for name, content in artifacts.items():
        with (output / name).open("xb") as stream:
            stream.write(content)
    print(json.dumps({"status": "prepared", "planSha256": sha(raw_plan), "originalClauses": len(base),
                      "ratAdditions": len(exclusions), "normalizedClauses": len(normalized),
                      "anchorVariables": sorted(anchor_ids), "splitVertex": vertex, "colors": colors,
                      "rootAssigned": root_fixed, "additionalAssignmentsByColor": gains,
                      "artifacts": {name: sha(content) for name, content in artifacts.items()}}, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("G440 preparation requires Python assertions")
    main()
