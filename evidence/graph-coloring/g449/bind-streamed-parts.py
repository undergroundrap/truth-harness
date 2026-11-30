import hashlib
import json
import pathlib
import sys


def canonical(clause):
    return tuple(sorted(clause))


def read_dimacs(path):
    raw = path.read_bytes()
    header, *lines = raw.decode("ascii").splitlines()
    p, cnf, variables, count = header.split()
    variables, count = int(variables), int(count)
    assert (p, cnf) == ("p", "cnf") and variables > 0 and count == len(lines)
    clauses = []
    for line in lines:
        *clause, end = map(int, line.split())
        assert end == 0 and all(0 < abs(lit) <= variables for lit in clause)
        clauses.append(tuple(clause))
    return variables, clauses, hashlib.sha256(raw).hexdigest()


def residual_from_lsr(base, proof, variables):
    active = dict(enumerate(map(canonical, base), 1))
    digest = hashlib.sha256()
    additions, deletions, last_id = 0, 0, len(base)
    with proof.open("rb") as source:
        for line in source:
            digest.update(line)
            if not line.strip():
                continue
            record = line.split()
            stamp = int(record[0])
            assert stamp > 0 and record[-1] == b"0"
            last_id = max(last_id, stamp)
            if record[1] == b"d":
                for key in map(int, record[2:-1]):
                    del active[key]
                    deletions += 1
                continue
            assert stamp not in active
            pivot = int(record[1])
            assert pivot != 0, "The recorded symmetry prefix has no empty clause"
            # LSR starts the substitution at the second occurrence of the pivot.
            clause = [pivot]
            for token in record[2:]:
                value = int(token)
                if value == 0 or value == pivot:
                    break
                clause.append(value)
            assert all(0 < abs(lit) <= variables for lit in clause)
            active[stamp] = canonical(clause)
            additions += 1
    return active, {"sha256": digest.hexdigest(), "bytes": proof.stat().st_size,
                    "additions": additions, "deletions": deletions, "lastId": last_id}


def main():
    if not __debug__:
        raise RuntimeError("This binding check requires Python assertions")
    inputs, proof, *mapping_output = map(pathlib.Path, sys.argv[1:])
    assert len(mapping_output) <= 1
    variables, base, base_digest = read_dimacs(inputs / "base.cnf")
    assert base_digest == "289d6b5d6922264a38075fc39ea42eab19044ff4b006a5c1b6fe475363bc2e62"
    active, prefix = residual_from_lsr(base, proof, variables)

    cubes = {}
    for line in (inputs / "cubes.txt").read_text(encoding="ascii").splitlines():
        name, *terms = line.split()
        assert name not in cubes
        cube = tuple(map(int, terms))
        assert cube and all(0 < abs(lit) <= variables for lit in cube)
        assert len({abs(lit) for lit in cube}) == len(cube)
        cubes[name] = cube
    assert list(cubes) == [f"case{i}" for i in range(1, 7)]

    cover_variables, cover, cover_digest = read_dimacs(inputs / "coverage.cnf")
    assert cover_variables == variables and cover[:len(base)] == base
    negated_cubes = [tuple(-lit for lit in cube) for cube in cubes.values()]
    assert cover[-len(cubes):] == negated_cubes
    cover_base = {canonical(clause) for clause in cover[:-len(cubes)]}
    assert set(active.values()) == cover_base

    live_ids = {clause: index for index, clause in reversed(active.items())}
    branches = []
    mapping = []
    for name, cube in cubes.items():
        count, clauses, digest = read_dimacs(inputs / f"{name}.cnf")
        assert count == variables and clauses[:len(base)] == base
        assert clauses[-len(cube):] == [(lit,) for lit in cube]
        assert all(canonical(clause) in cover_base for clause in clauses[:-len(cube)])
        branches.append({"name": name, "sha256": digest, "clauses": len(clauses), "cube": cube})
        units = {(lit,) for lit in cube}
        hint_ids = [0 if clause in units else live_ids[canonical(clause)] for clause in clauses]
        mapping.append((name, sorted(-lit for lit in cube), hint_ids))

    cover_ids = [live_ids[canonical(clause)] for clause in cover[:-len(cubes)]]
    cover_ids.extend(-i for i in range(1, len(cubes) + 1))
    mapping.append(("coverage", [], cover_ids))
    if mapping_output:
        with mapping_output[0].open("x", encoding="ascii", newline="\n") as destination:
            print(variables, prefix["lastId"], len(mapping), file=destination)
            for name, weaken, hints in mapping:
                print(name, len(weaken), len(hints), file=destination)
                print(*weaken, file=destination)
                print(*hints, file=destination)

    print(json.dumps({
        "status": "parts-bound", "baseSha256": base_digest, "baseClauses": len(base),
        "variables": variables, "prefix": prefix, "liveClauses": len(active),
        "distinctLiveClauses": len(cover_base), "branches": branches,
        "coverage": {"sha256": cover_digest, "clauses": len(cover), "negatedCubes": negated_cubes},
    }, indent=2))


if __name__ == "__main__":
    main()
