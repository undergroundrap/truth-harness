#!/usr/bin/env python3
import argparse
import hashlib
import itertools
import json
import pathlib
import runpy
import statistics
import subprocess

ARMS = ("baseline", "reuse")
CHECKED = "four-coloring-checked"
STATUSES = (CHECKED, "timeout", "unconfirmed-unsat", "solver-error")


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def file_digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def compact(value):
    return json.dumps(value, separators=(",", ":")).encode("ascii")


def dimacs(edges, vertices, colors, *, anchored=False):
    choices = [[v * colors + c for c in range(1, colors + 1)] for v in range(vertices)]
    clauses = list(choices)
    clauses.extend([-choices[u][c], -choices[v][c]] for u, v in edges for c in range(colors))
    if anchored:
        successors = [set() for _ in range(vertices)]
        for u, v in edges:
            successors[u].add(v)
        anchor = next((u, v, w) for u, v in edges for w in sorted(successors[u] & successors[v]))
        clauses.extend([-a, -b] for choice in choices for a, b in itertools.combinations(choice, 2))
        clauses.extend([choices[v][c]] for c, v in enumerate(anchor))
    rows = (f"p cnf {vertices * colors} {len(clauses)}\n", *(
        " ".join(map(str, clause)) + " 0\n" for clause in clauses
    ))
    return "".join(rows).encode("ascii")


def check_witness(edges, witness, palette, vertices=447):
    assert isinstance(witness, str) and len(witness) == vertices and set(witness) <= set(palette)
    assert all(witness[u] != witness[v] for u, v in edges), "monochromatic edge"


def seed_geometry(graphs, builder, frozen_seeds, receipt):
    pins = receipt["cases"]
    assert [seed["label"] for seed in frozen_seeds] == [pin["label"] for pin in pins]
    assert digest(builder.read_bytes()) == receipt["graphBuilderSha256"]
    author = runpy.run_path(str(builder))
    multiply, conjugate = author["mul"], author["conj"]
    comparisons = 0

    def unit(a, b):
        nonlocal comparisons
        comparisons += 1
        difference = [x - y for x, y in zip(a, b, strict=True)]
        return multiply(difference, conjugate(difference)) == [49**2] + [0] * 11

    def pair_neighbors(seed, pair):
        a, b = [tuple(map(int, endpoint["point"])) for endpoint in pair]
        assert a != b and a not in seed and b not in seed and unit(a, b), "invalid insertion pair"
        neighbors = [[v for v, original in enumerate(seed) if unit(point, original)] for point in (a, b)]
        assert neighbors == [endpoint["neighbors"] for endpoint in pair], "changed insertion neighbors"
        return (a, b), neighbors

    seeds = {}
    for pin, frozen in zip(pins, frozen_seeds, strict=True):
        label = pin["label"]
        raw = (graphs / f"{label}.json").read_bytes()
        assert digest(raw) == pin["exactGraphSha256"] == frozen["inputSha256"]
        data = json.loads(raw)
        points = list(map(tuple, data["points"]))
        assert data["denominator"] == 49 and len(points) == len(set(points)) == pin["vertices"] == 448
        assert all(len(point) == 12 and all(type(c) is int for c in point) for point in points)
        edges = [(u, v) for u, v in itertools.combinations(range(len(points)), 2) if unit(points[u], points[v])]
        assert len(edges) == pin["edges"] and edges == list(map(tuple, data["edges"]))
        pairs = [pair_neighbors(points, pair) for pair in frozen["pairs"]]
        seeds[label] = (points, edges, pairs)

    first = frozen_seeds[0]
    original, other = first["pairs"][0]
    changed = dict(original, neighbors=original["neighbors"][1:])
    try:
        pair_neighbors(seeds[first["label"]][0], [changed, other])
    except AssertionError as error:
        assert str(error) == "changed insertion neighbors"
    else:
        raise AssertionError("the changed insertion neighbor list passed")
    return seeds, comparisons


def edited_geometry(seeds, cases):
    graphs = []
    point_sets = set()
    edge_sets = set()
    for index, edit in enumerate(cases):
        assert index == edit["index"]
        seed, edges, pairs = seeds[edit["seed"]]
        removed = set(edit["remove"])
        assert len(removed) == 3 and removed <= set(range(len(seed)))
        inserted, neighbors = pairs[edit["pair"]]
        keep = [v for v in range(len(seed)) if v not in removed]
        label = {old: new for new, old in enumerate(keep)}
        points = [seed[v] for v in keep] + list(inserted)
        assert len(points) == len(set(points)) == 447
        final_edges = [(label[u], label[v]) for u, v in edges if u in label and v in label]
        final_edges += [(label[v], len(keep) + i) for i, nearby in enumerate(neighbors) for v in nearby if v in label]
        final_edges.append((445, 446))
        final_edges.sort()
        assert len(final_edges) == edit["edges"]
        coordinate_order = sorted(range(len(points)), key=points.__getitem__)
        coordinate_rank = {old: new for new, old in enumerate(coordinate_order)}
        coordinate_string = ";".join(",".join(map(str, points[v])) for v in coordinate_order)
        canonical = sorted(sorted((coordinate_rank[u], coordinate_rank[v])) for u, v in final_edges)
        coordinates_hash = digest(coordinate_string.encode("ascii"))
        adjacency_hash = digest(compact(canonical))
        assert coordinates_hash == edit["coordinateSha256"] and coordinates_hash not in point_sets
        assert adjacency_hash == edit["canonicalEdgesSha256"] and adjacency_hash not in edge_sets
        point_sets.add(coordinates_hash)
        edge_sets.add(adjacency_hash)
        assert digest(dimacs(final_edges, 447, 4)) == edit["formulaSha256"]
        assert digest(dimacs(final_edges, 447, 4, anchored=True)) == edit["comparisonFormulaSha256"]
        graphs.append(final_edges)
    return graphs


def load_attempts(shards, cases, graphs, limits):
    attempts = {}
    launches = set()
    files = []
    for shard, path in enumerate(shards):
        raw = path.read_bytes()
        rows = [json.loads(line) for line in raw.splitlines()]
        files.append({"shard": shard, "bytes": len(raw), "sha256": digest(raw), "records": len(rows)})
        expected = [(edit, arm) for edit in cases if edit["index"] % limits["shards"] == shard
                    for arm in (ARMS if edit["index"] % 2 == 0 else ARMS[::-1])]
        assert len(rows) <= len(expected)
        for row, (edit, arm) in zip(rows, expected):
            index = edit["index"]
            assert row["index"] == index and row["seed"] == edit["seed"] and row["arm"] == arm
            assert row["comparisonFormulaSha256"] == edit["comparisonFormulaSha256"]
            assert row["status"] in STATUSES
            assert row["milliseconds"] >= 0 and row["cpuMicroseconds"] >= 0
            launches.add(row["solverSha256"])
            if row["status"] == CHECKED:
                check_witness(graphs[index], row["witness"], "0123")
            else:
                assert "witness" not in row
            attempts[index, arm] = row
    assert len(launches) <= 1
    return attempts, files, next(iter(launches), None)


def metrics(selected, attempts, arm):
    rows = [attempts.get((edit["index"], arm)) for edit in selected]
    recorded = [row for row in rows if row is not None]
    wall = [row["milliseconds"] for row in recorded]
    witness_cpu = sum(row["cpuMicroseconds"] for row in recorded if row["status"] == CHECKED)
    by_status = {status: sum(row["status"] == status for row in recorded) for status in STATUSES}
    return {"scheduled": len(rows), "recorded": len(recorded), "missing": len(rows) - len(recorded),
            **by_status, "unresolved": len(rows) - by_status[CHECKED], "wallMilliseconds": sum(wall),
            "medianWallMilliseconds": statistics.median(wall) if wall else None,
            "cpuMicroseconds": sum(row["cpuMicroseconds"] for row in recorded),
            "witnessCpuMicroseconds": witness_cpu,
            "methods": {method: sum(row["status"] == CHECKED and row["method"] == method for row in recorded)
                        for method in ("solver", "completion", "repair")}}


def paired_metrics(cases, attempts):
    counts = {"bothChecked": 0, "baselineOnly": 0, "reuseOnly": 0, "neitherChecked": 0}
    both_wall = dict.fromkeys(ARMS, 0)
    both_cpu = dict.fromkeys(ARMS, 0)
    for edit in cases:
        rows = [attempts.get((edit["index"], arm), {}) for arm in ARMS]
        checked = tuple(row.get("status") == CHECKED for row in rows)
        key = {(True, True): "bothChecked", (True, False): "baselineOnly",
               (False, True): "reuseOnly", (False, False): "neitherChecked"}[checked]
        counts[key] += 1
        if key == "bothChecked":
            for arm, row in zip(ARMS, rows, strict=True):
                both_wall[arm] += row["milliseconds"]
                both_cpu[arm] += row["cpuMicroseconds"]
    return {**counts, "bothCheckedWallMilliseconds": both_wall, "bothCheckedCpuMicroseconds": both_cpu}


def model_witness(log, edges, colors, vertices=447):
    rows = log.read_text(encoding="ascii").splitlines()
    assert "s SATISFIABLE" in rows
    seen = [[] for _ in range(vertices)]
    for row in rows:
        if row.startswith("v "):
            for literal in map(int, row.split()[1:]):
                assert abs(literal) <= vertices * colors
                if literal > 0:
                    vertex, color = divmod(literal - 1, colors)
                    seen[vertex].append(color)
    assert all(seen)
    witness = "".join(str(active[0]) for active in seen)
    check_witness(edges, witness, "01234"[:colors], vertices)
    return witness


def follow_up_results(directory, selected, cases, graphs, limits, checker):
    if checker:
        assert file_digest(checker) == "4391d7029e33d3f6f6d985e2482192ddb10be8ea4f80aaeac4a00513593c53e2"
    results = []
    for index in selected:
        folder = directory / str(index)
        limits_path = folder / "limits.txt"
        if not limits_path.is_file():
            results.append({"index": index, "status": "no-receipt"})
            continue
        measured = dict(line.split("=", 1) for line in limits_path.read_text(encoding="ascii").splitlines())
        assert int(measured["case_index"]) == index
        proof = folder / "proof.lrat"
        if proof.is_file():
            assert proof.stat().st_size == int(measured["proof_bytes"]) <= limits["proofBytes"]
            assert file_digest(proof) == measured["proof_sha256"]
        result = {"index": index, "formulaSha256": cases[index]["formulaSha256"],
                  "status": "unresolved", "measured": measured}
        if measured["solver_exit"] == "10":
            result.update(status=CHECKED, witness=model_witness(folder / "four-solver.log", graphs[index], 4))
        elif measured["four_refutation"] == "verified" and proof.is_file() and checker:
            original = directory / f"{index}-four.cnf"
            assert file_digest(original) == result["formulaSha256"]
            try:
                replay = subprocess.run([checker, "-s", original, proof], check=False, capture_output=True,
                                        text=True, timeout=limits["checkerSeconds"])
            except subprocess.TimeoutExpired:
                result["freshChecker"] = "timeout"
            else:
                result["freshChecker"] = {"exit": replay.returncode, "status": replay.stdout.strip()}
                if replay.returncode == 0 and "s VERIFIED UNSAT" in replay.stdout.splitlines():
                    result["status"] = "four-refuted"
                    if measured["five_solver_exit"] == "10":
                        result.update(status="five-chromatic-replayed",
                                      witness=model_witness(folder / "five-solver.log", graphs[index], 5))
        results.append(result)
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("graphs", type=pathlib.Path)
    parser.add_argument("builder", type=pathlib.Path)
    parser.add_argument("shards", nargs="*", type=pathlib.Path)
    parser.add_argument("--export", type=pathlib.Path)
    parser.add_argument("--follow-up", type=pathlib.Path)
    parser.add_argument("--checker", type=pathlib.Path)
    parser.add_argument("--repair-example", nargs=2, metavar=("INDEX", "OUTPUT"))
    args = parser.parse_args()
    local = pathlib.Path(__file__).parent
    plan_raw = (local / "paired-edit-plan.json").read_bytes()
    plan = json.loads(plan_raw)
    scope = json.loads((local / "paired-edit-scope.json").read_bytes())
    receipt = json.loads((local / plan["seedReceipt"]).read_bytes())
    assert digest(plan_raw) == scope["planSha256"]
    cases = scope["cases"]
    assert digest(compact(cases)) == scope["orderedCasesSha256"]
    assert len(cases) == 480 and scope["duplicateCount"] == 0
    seeds, comparisons = seed_geometry(args.graphs, args.builder, scope["seeds"], receipt)
    graphs = edited_geometry(seeds, cases)
    assert not args.shards or len(args.shards) == plan["comparison"]["shards"]
    attempts, files, solver = load_attempts(args.shards, cases, graphs, plan["comparison"])
    first = next((row for row in attempts.values() if row["status"] == CHECKED), None)
    if first:
        witness = first["witness"]
        assert witness[-1] != witness[-2] and graphs[first["index"]][-1] == (445, 446)
        try:
            check_witness(graphs[first["index"]], witness[:-1] + witness[-2], "0123")
        except AssertionError as error:
            assert str(error) == "monochromatic edge"
        else:
            raise AssertionError("the changed coloring passed")

    def status(index, arm):
        return attempts.get((index, arm), {}).get("status")

    def confirmed(index):
        return any(status(index, arm) == CHECKED for arm in ARMS)

    unresolved = [edit["index"] for edit in cases if not confirmed(edit["index"])]
    followup = sorted(unresolved, key=lambda index: (
        not any(status(index, arm) == "unconfirmed-unsat" for arm in ARMS), index
    ))[:plan["followUp"]["maxCandidates"]] if args.shards else []
    result = {"status": "replayed", "key": scope["key"], "orderedCasesSha256": scope["orderedCasesSha256"],
              "geometry": {"candidates": len(graphs), "squaredDistanceChecks": comparisons,
                           "exactEdgesAcrossCandidates": sum(map(len, graphs)),
                           "unanchoredFormulas": len(graphs), "comparisonFormulas": len(graphs),
                           "changedNeighborsRejected": True},
              "attempts": {"files": files, "solverSha256": solver, "changedColorRejected": first is not None,
                           "total": {arm: metrics(cases, attempts, arm) for arm in ARMS},
                           "bySeed": {seed: {arm: metrics([edit for edit in cases if edit["seed"] == seed],
                                                         attempts, arm) for arm in ARMS}
                                      for seed in plan["seeds"]},
                           "paired": paired_metrics(cases, attempts),
                           "checkedByEither": len(cases) - len(unresolved), "unresolvedInBoth": unresolved,
                           "selectedFollowUp": followup}}
    if args.export:
        assert args.shards, "follow-up export requires arm records"
        for index in followup:
            with (args.export / f"{index}-four.cnf").open("xb") as file:
                file.write(dimacs(graphs[index], 447, 4))
            with (args.export / f"{index}-five.cnf").open("xb") as file:
                file.write(dimacs(graphs[index], 447, 5))
    if args.repair_example:
        label, output = args.repair_example
        index = int(label)
        row = attempts[index, "reuse"]
        assert row["status"] == CHECKED and row["method"] == "repair"
        graph = {"key": f"{scope['key']}/{index}", "vertices": 447, "colors": 4,
                 "edges": graphs[index], "witness": list(map(int, row["witness"]))}
        with pathlib.Path(output).open("xb") as file:
            file.write(compact(graph) + b"\n")
    if args.follow_up:
        assert args.shards, "follow-up replay requires arm records"
        results = follow_up_results(args.follow_up, followup, cases, graphs, plan["followUp"], args.checker)
        checked = [row["index"] for row in results if row["status"] == CHECKED]
        closed = {row["index"] for row in results if row["status"] in (CHECKED, "five-chromatic-replayed")}
        result["followUp"] = {"results": results, "additionalFourColorings": checked,
                              "unresolved": [index for index in unresolved if index not in closed]}
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("This replay requires Python assertions")
    main()
