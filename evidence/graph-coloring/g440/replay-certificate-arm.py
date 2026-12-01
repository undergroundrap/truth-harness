import hashlib
import json
import pathlib
import subprocess
import sys
import time


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    input_path, proof_path, checker_path = map(pathlib.Path, sys.argv[1:4])
    arm = sys.argv[4]
    local = pathlib.Path(__file__).parent
    protocol = sys.argv[5] if len(sys.argv) == 6 else "certificate"
    assert protocol in ("certificate", "normalized")
    plan_path = local / f"{protocol}-plan.json"
    plan = json.loads(plan_path.read_bytes())
    frozen = json.loads((local / f"{protocol}-inputs.json").read_bytes())
    assert sha(plan_path) == frozen["planSha256"]
    assert arm in plan["arms"]
    assert sha(checker_path) == plan["checkerSha256"]
    formula = input_path / f"{arm}.cnf"
    branch_hashes = {row["name"]: row["sha256"] for row in frozen.get("split", {}).get("branches", [])}
    expected = frozen["artifacts"].get(formula.name, branch_hashes.get(arm))
    assert sha(formula) == expected
    file = proof_path / "limits.txt"
    if not file.is_file():
        print(json.dumps({"arm": arm, "formulaSha256": expected, "status": "missing-solver-measurement"}))
        return
    measured = dict(line.split("=", 1) for line in file.read_text(encoding="ascii").splitlines())
    assert measured["arm"] == arm and measured["formula_sha256"] == expected
    proof = proof_path / "proof.lrat"
    proof_bytes = int(measured["proof_bytes"])
    budget = plan.get("budgets", {}).get(arm)
    proof_limit = budget["proofBytes"] if budget else plan["limits"]["proofBytesPerArm"]
    assert 0 <= proof_bytes <= proof_limit
    if proof.is_file():
        assert proof.stat().st_size == proof_bytes and sha(proof) == measured["proof_sha256"]
    else:
        assert proof_bytes == 0 and measured["proof_sha256"] == "none"
    solver_exit = int(measured["solver_exit"])
    output = {"arm": arm, "formulaSha256": expected, "solverExit": solver_exit,
              "started": measured["started"], "solverSeconds": int(measured["solver_seconds"]),
              "solverCpuMicroseconds": int(measured["cpu_microseconds"]),
              "solverPeakBytes": int(measured["peak_bytes"]),
              "proofBytes": proof_bytes, "proofSha256": measured["proof_sha256"], "status": "unresolved"}
    if budget:
        assert int(measured["cpu_budget_seconds"]) == budget["cpuSeconds"]
        assert output["solverCpuMicroseconds"] >= 0
        assert measured["solver_cutoff"] in ("none", "cpu-time", "wall-time")
        output["cpuBudgetSeconds"] = budget["cpuSeconds"]
        output["withinCpuBudget"] = output["solverCpuMicroseconds"] <= budget["cpuSeconds"] * 1_000_000
    log = (proof_path / "solver.log").read_bytes().splitlines()
    if solver_exit == 20:
        assert b"s UNSATISFIABLE" in log and proof_bytes > 0
        before = time.monotonic()
        try:
            replay = subprocess.run([checker_path, "-s", formula, proof], capture_output=True, text=True,
                                    check=False, timeout=plan["limits"]["checkerSecondsPerArm"])
        except subprocess.TimeoutExpired:
            output["checkerStatus"] = "timeout"
        else:
            output["checkerExit"] = replay.returncode
            output["checkerStatus"] = next((line[2:] for line in replay.stdout.splitlines()
                                            if line.startswith("s ")), "no-verdict")
            if replay.returncode == 0 and output["checkerStatus"] == "VERIFIED UNSAT":
                output["status"] = "checked-refutation"
        output["checkerSeconds"] = round(time.monotonic() - before, 3)
    elif solver_exit == 10:
        assert b"s SATISFIABLE" in log
        output["status"] = "model-verification-required"
    elif budget and measured["solver_cutoff"] != "none":
        output["solverLimit"] = measured["solver_cutoff"]
    elif solver_exit == 124:
        output["solverLimit"] = "wall-time"
    elif solver_exit == 153:
        output["solverLimit"] = "proof-file-size"
    elif budget and solver_exit in (137, 152) and output["solverCpuMicroseconds"] >= (budget["cpuSeconds"] - 2) * 1_000_000:
        output["solverLimit"] = "cpu-time"
    else:
        output["solverLimit"] = "other-exit"
    output["checkerPeakBytes"] = int(pathlib.Path("/sys/fs/cgroup/memory.peak").read_text())
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("G440 replay requires Python assertions")
    main()
