import gzip
import hashlib
import json
import pathlib
import sys

if not __debug__:
    raise RuntimeError("This replay requires Python assertions")
if len(sys.argv) != 5 or sys.argv[1] not in {"prepare", "assemble"}:
    raise SystemExit("Usage: split-lrat.py prepare|assemble BASE.cnf PLAN.json OUTPUT_DIRECTORY")
mode = sys.argv[1]
base_file, plan_file, parts = map(pathlib.Path, sys.argv[2:])
plan = json.loads(plan_file.read_text(encoding="ascii"))
base = base_file.read_bytes()
assert hashlib.sha256(base).hexdigest() == plan["baseSha256"]
header, *clauses = base.decode("ascii").splitlines()
p, cnf, variables, count = header.split()
variables, count = int(variables), int(count)
assert (p, cnf) == ("p", "cnf") and len(clauses) == count == plan["baseClauses"]
assert len(plan["children"]) == 2 and len(plan["branches"]) == 4
first = plan["firstSplit"]
next_id = count + 1
output = sys.stdout


def emit_clause(literals, hints):
    global next_id
    identity = next_id
    next_id += 1
    output.write(" ".join(map(str, [identity, *literals, 0, *hints, 0])) + "\n")
    return identity


def emit_deletions(items):
    ids = sorted(set(items))
    if ids:
        output.write(f"{next_id - 1} d " + " ".join(map(str, ids)) + " 0\n")


def checked_formula(branch, expected):
    assert branch["cube"] == expected
    assert all(1 <= abs(v) <= variables for v in expected)
    assert len({abs(v) for v in expected}) == 2
    name = branch["name"]
    assert name in {"split00", "split01", "split10", "split11"}
    exact = f"p cnf {variables} {count + len(expected)}\n"
    exact += "\n".join(clauses) + "\n" + "".join(f"{lit} 0\n" for lit in expected)
    raw = exact.encode("ascii")
    assert hashlib.sha256(raw).hexdigest() == branch["sha256"]
    return parts / f"{name}.cnf", raw


def replay_branch(branch, expected):
    name = branch["name"]
    fixed = count + len(expected)
    learned = {}
    final = None
    with gzip.open(parts / f"{name}.lrat.gz", "rt", encoding="ascii") as trace:
        for line in trace:
            tokens = line.split()
            if not tokens:
                continue
            if final is not None:
                assert tokens[1] == "d"
                continue
            identity = int(tokens[0])
            if tokens[1] == "d":
                assert tokens[-1] == "0"
                deleted = []
                for local in map(int, tokens[2:-1]):
                    if local > fixed:
                        global_id = learned.pop(local, None)
                        if global_id is not None:
                            deleted.append(global_id)
                emit_deletions(deleted)
                continue
            zero = tokens.index("0", 1)
            assert tokens[-1] == "0" and identity > fixed and identity not in learned
            original = list(map(int, tokens[1:zero]))
            literals = list(dict.fromkeys(original + [-lit for lit in expected]))
            tautology = any(-lit in literals for lit in literals)
            if tautology:
                learned[identity] = None
                continue
            hints = []
            for local in map(int, tokens[zero + 1:-1]):
                assert 0 < local < identity, "Expected chronological RUP additions"
                if local <= count:
                    hints.append(local)
                elif local > fixed:
                    mapped = learned[local]
                    if mapped is not None:
                        hints.append(mapped)
            result = emit_clause(literals, hints)
            learned[identity] = result
            if not original:
                final = result
    assert final is not None, f"{name} did not derive the empty clause"
    emit_deletions(value for value in learned.values() if value is not None and value != final)
    return final


pairs = []
for pair_index, sign in enumerate((first, -first)):
    child = plan["children"][pair_index]
    assert child["firstLiteral"] == sign
    split = child["split"]
    left = plan["branches"][2 * pair_index]
    right = plan["branches"][2 * pair_index + 1]
    pairs.append((sign, split, left, right))

formulas = [checked_formula(branch, cube)
            for sign, split, left, right in pairs
            for branch, cube in ((left, [sign, split]), (right, [sign, -split]))]
assert len({path for path, _ in formulas}) == 4
if mode == "prepare":
    for path, content in formulas:
        with path.open("xb") as output_file:
            output_file.write(content)
    sys.exit(0)

for path, content in formulas:
    assert path.read_bytes() == content
    assert path.with_suffix(".lrat.gz").is_file()

result = []
for sign, split, left, right in pairs:
    positive = replay_branch(left, [sign, split])
    negative = replay_branch(right, [sign, -split])
    result.append(emit_clause([-sign], [positive, negative]))
    emit_deletions([positive, negative])
emit_clause([], result)
