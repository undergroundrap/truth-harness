import hashlib
import json
import pathlib
import sys


def main():
    inputs = pathlib.Path(sys.argv[1])
    local = pathlib.Path(__file__).parent
    plan = (local / "certificate-plan.json").read_bytes()
    frozen = json.loads((local / "certificate-inputs.json").read_bytes())

    def digest(raw):
        return hashlib.sha256(raw).hexdigest()

    def read(name, expected):
        raw = (inputs / name).read_bytes()
        assert digest(raw) == expected, f"{name} does not match the freeze"
        return raw

    def cnf(raw):
        header, *rows = raw.decode("ascii").splitlines()
        p, cnf_tag, variables, count = header.split()
        assert (p, cnf_tag) == ("p", "cnf") and int(variables) == 1760 and int(count) == len(rows)
        clauses = [list(map(int, row.split())) for row in rows]
        assert all(clause and clause[-1] == 0 and all(0 < abs(literal) <= 1760 for literal in clause[:-1])
                   for clause in clauses)
        return [clause[:-1] for clause in clauses]

    def check_prefix(base, added, final):
        assert base + added == final, "Strengthened formula differs from the checked live clauses"

    assert digest(plan) == frozen["planSha256"]
    raw = {name: read(name, expected) for name, expected in frozen["artifacts"].items()}
    assert digest(raw["original.cnf"]) == json.loads(plan)["baseSha256"]
    base = cnf(raw["original.cnf"])
    stronger = cnf(raw["strengthened.cnf"])
    additions = []
    for identity, row in enumerate(raw["strengthening.lrat"].decode("ascii").splitlines(), len(base) + 1):
        actual, *tokens = list(map(int, row.split()))
        zero = tokens.index(0)
        assert actual == identity and zero > 0 and tokens[-1] == 0
        assert all(0 < hint < identity for hint in tokens[zero + 1:-1])
        additions.append(tokens[:zero])
    check_prefix(base, additions, stronger)
    altered = [*stronger[:-1], [-stronger[-1][0], *stronger[-1][1:]]]
    try:
        check_prefix(base, additions, altered)
    except AssertionError as error:
        assert str(error) == "Strengthened formula differs from the checked live clauses"
    else:
        raise AssertionError("A changed live clause passed")

    split = json.loads(raw["split.json"])
    assert split == frozen["split"]
    assert split["baseSha256"] == digest(raw["strengthened.cnf"]) and split["baseClauses"] == len(stronger)
    root = split["firstSplit"]
    left, right = split["children"]
    assert [left["firstLiteral"], right["firstLiteral"]] == [root, -root]
    cubes = [[root, left["split"]], [root, -left["split"]],
             [-root, right["split"]], [-root, -right["split"]]]
    assert all(len({abs(lit) for lit in cube}) == 2 for cube in cubes)
    assert [row["name"] for row in split["branches"]] == ["split00", "split01", "split10", "split11"]
    assert [row["cube"] for row in split["branches"]] == cubes
    for branch in split["branches"]:
        leaf = cnf(read(branch["name"] + ".cnf", branch["sha256"]))
        assert leaf == stronger + [[literal] for literal in branch["cube"]]
    blockers = [[-literal for literal in cube] for cube in cubes]
    assert cnf(raw["coverage.cnf"]) == blockers
    assert cnf(raw["coverage-missing.cnf"]) == blockers[:-1]
    # The last cube fixes both variables. Each remaining blocker has a literal made true by those choices.
    assert all(any(literal in cubes[-1] for literal in clause) for clause in blockers[:-1])
    print(json.dumps({"status": "bound", "originalClauses": len(base), "rupAdditions": len(additions),
                      "strengthenedClauses": len(stronger), "exactLeafFormulas": len(cubes),
                      "negatedCubes": len(blockers), "changedLiveClauseRejected": True,
                      "missingCubeLeavesModel": True}, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("G440 verification requires Python assertions")
    main()
