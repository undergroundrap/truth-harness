import hashlib
import itertools
import json
import pathlib
import subprocess
import sys


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def line(parts):
    return " ".join(map(str, parts)) + "\n"


def dimacs(variables, clauses):
    return (f"p cnf {variables} {len(clauses)}\n" +
            "".join(line([*clause, 0]) for clause in clauses)).encode("ascii")


def prefix(clauses, vertices):
    edges = {}
    next_vertices = [set() for _ in range(vertices)]
    for identity, clause in enumerate(clauses[vertices:-3], vertices + 1):
        left, right = [-literal - 1 for literal in clause]
        u, color = divmod(left, 4)
        v, right_color = divmod(right, 4)
        assert u < v and color == right_color and (u, v, color) not in edges
        edges[u, v, color] = identity
        next_vertices[u].add(v)
    triangles = [(u, v, w) for u, following in enumerate(next_vertices) for v in sorted(following)
                 for w in sorted(following.intersection(next_vertices[v]))]
    additional = []
    proof = []

    def add(clause, hints):
        additional.append(clause)
        identity = len(clauses) + len(additional)
        proof.append(line([identity, *clause, 0, *hints, 0]))
        return identity

    for u, v, w in triangles:
        for a, b in itertools.combinations(range(4), 2):
            required = [vertex * 4 + color + 1 for vertex in (u, v, w) for color in (a, b)]
            c, d = [color for color in range(4) if color not in (a, b)]
            helpers = []
            for first, other in ((c, d), (d, c)):
                # With these six literals false and u using first, v and w are forced to other.
                helpers.append(add([*required, -(u * 4 + first + 1)],
                                   [edges[u, v, first], edges[u, w, first], v + 1, w + 1, edges[v, w, other]]))
            add(required, [*helpers, u + 1])
    return additional, "".join(proof).encode("ascii"), len(triangles)


def unit_propagator(variables, clauses):
    affected = [[] for _ in range(2 * variables + 1)]
    units = []
    for clause in clauses:
        if len(clause) == 1:
            units.append(clause[0])
        for literal in clause:
            affected[literal].append(clause)

    def propagate(assumptions):
        values = [0] * (variables + 1)
        queue = [*units, *assumptions]
        for literal in queue:
            var = abs(literal)
            sign = 1 if literal > 0 else -1
            if values[var] == -sign:
                return None
            if values[var] == sign:
                continue
            values[var] = sign
            for clause in affected[-literal]:
                free = []
                for item in clause:
                    placed = values[abs(item)]
                    if placed * item > 0:
                        break
                    if placed == 0:
                        free.append(item)
                else:
                    if not free:
                        return None
                    if len(free) == 1:
                        queue.append(free[0])
        return values

    return propagate


def split_selector(variables, clauses):
    propagate = unit_propagator(variables, clauses)

    def choose(cube):
        fixed = propagate(cube)
        assert fixed is not None, "Split applies to a live parent"
        assigned = sum(value != 0 for value in fixed)
        best = None
        for var in range(1, variables + 1):
            if fixed[var]:
                continue
            counts = []
            for lit in (var, -var):
                after = propagate([*cube, lit])
                counts.append(variables + 1 if after is None else sum(value != 0 for value in after) - assigned)
            # Live children allow a second split without adding arbitrary variables.
            if not cube and variables + 1 in counts:
                continue
            candidate = (min(counts), max(counts), -var, counts)
            if best is None or candidate[:3] > best[:3]:
                best = candidate
        assert best is not None
        return -best[2], best[3]

    return choose


def main():
    original_path, output = map(pathlib.Path, sys.argv[1:])
    local = pathlib.Path(__file__).parent
    raw_plan = (local / "certificate-plan.json").read_bytes()
    plan = json.loads(raw_plan)
    raw = original_path.read_bytes()
    assert sha(raw) == plan["baseSha256"]
    header, *rows = raw.decode("ascii").splitlines()
    assert header == "p cnf 1760 8839" and len(rows) == 8839
    variables = 1760
    clauses = [list(map(int, row.split()))[:-1] for row in rows]
    assert dimacs(variables, clauses) == raw
    additional, lrat, triangles = prefix(clauses, variables // 4)
    strengthened = clauses + additional
    stronger_raw = dimacs(variables, strengthened)
    choose = split_selector(variables, strengthened)
    root, root_counts = choose([])
    children = []
    branches = []
    for left, sign in enumerate((root, -root)):
        child, counts = choose([sign])
        children.append({"firstLiteral": sign, "split": child, "propagated": counts})
        for right, next_literal in enumerate((child, -child)):
            cube = [sign, next_literal]
            branches.append({"name": f"split{left}{right}", "cube": cube,
                             "sha256": sha(dimacs(variables, strengthened + [[literal] for literal in cube]))})
    split = {"baseSha256": sha(stronger_raw), "baseClauses": len(strengthened), "firstSplit": root,
             "firstPropagated": root_counts, "children": children, "branches": branches}
    blockers = [[-lit for lit in branch["cube"]] for branch in branches]
    cover = dimacs(variables, blockers)
    missing = dimacs(variables, blockers[:-1])
    proof = (line([5, -root, 0, 1, 2, 0]) + line([6, root, 0, 3, 4, 0]) + line([7, 0, 5, 6, 0])).encode("ascii")
    artifacts = {"original.cnf": raw, "strengthened.cnf": stronger_raw, "strengthening.lrat": lrat,
                 "split.json": (json.dumps(split, indent=2) + "\n").encode("ascii"),
                 "coverage.cnf": cover, "coverage-missing.cnf": missing, "coverage.lrat": proof}
    for name, contents in artifacts.items():
        with (output / name).open("xb") as stream:
            stream.write(contents)
    subprocess.run([sys.executable, "-B", str(local.parent / "g449/split-lrat.py"), "prepare",
                    str(output / "strengthened.cnf"), str(output / "split.json"), str(output)], check=True)
    print(json.dumps({"status": "prepared", "planSha256": sha(raw_plan), "triangles": triangles,
                      "rupAdditions": len(additional), "strengthenedClauses": len(strengthened),
                      "conflictPropagationScore": variables + 1, "split": split,
                      "artifacts": {name: sha(contents) for name, contents in artifacts.items()}}, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("G440 preparation requires Python assertions")
    main()
