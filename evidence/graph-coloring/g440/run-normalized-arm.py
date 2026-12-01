import datetime
import hashlib
import json
import os
import pathlib
import resource
import subprocess
import sys
import time


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def cpu_time():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def wait_for_solver(worker, budget, start):
    ticks_per_second = os.sysconf("SC_CLK_TCK")
    cpu_cutoff = (budget["cpuSeconds"] - 0.5) * ticks_per_second
    wall_cutoff = start + budget["wallSeconds"]
    stat = pathlib.Path(f"/proc/{worker.pid}/stat")
    while worker.poll() is None:
        try:
            fields = stat.read_text(encoding="ascii").rsplit(")", 1)[1].split()
        except (FileNotFoundError, ProcessLookupError):
            return worker.wait(), "none"
        # The fields after the executable name start at field 3 of proc_pid_stat.
        used = int(fields[11]) + int(fields[12])
        if used >= cpu_cutoff:
            worker.kill()
            return worker.wait(), "cpu-time"
        if time.monotonic() >= wall_cutoff:
            worker.kill()
            return worker.wait(), "wall-time"
        time.sleep(0.1)
    return worker.wait(), "none"


def main():
    arm = sys.argv[1]
    inputs, solver, output = map(pathlib.Path, sys.argv[2:])
    local = pathlib.Path(__file__).parent
    plan_file = local / "normalized-plan.json"
    plan = json.loads(plan_file.read_bytes())
    frozen = json.loads((local / "normalized-inputs.json").read_bytes())
    assert sha(plan_file) == frozen["planSha256"] and arm in plan["arms"]
    assert sha(solver) == plan["solverSha256"]
    formula = inputs / f"{arm}.cnf"
    formula_hash = sha(formula)
    assert formula_hash == frozen["artifacts"][formula.name]
    proof = output / "proof.lrat"
    assert not proof.exists()
    budget = plan["budgets"][arm]

    def set_limits():
        cpu, size = budget["cpuSeconds"], budget["proofBytes"]
        # The monitored process clock is the cutoff. The kernel CPU limit is a fallback.
        resource.setrlimit(resource.RLIMIT_CPU, (cpu + 1, cpu + 1))
        resource.setrlimit(resource.RLIMIT_FSIZE, (size, size))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    begin = time.monotonic()
    before_cpu = cpu_time()
    with (output / "solver.log").open("xb") as log:
        worker = subprocess.Popen([solver, *plan["solverArgs"], formula, proof], stdout=log,
                                  stderr=subprocess.STDOUT, preexec_fn=set_limits)
        code, cutoff = wait_for_solver(worker, budget, begin)
        code = code if code >= 0 else 128 - code
    duration = round(time.monotonic() - begin)
    micros = round((cpu_time() - before_cpu) * 1_000_000)
    peak = int(pathlib.Path("/sys/fs/cgroup/memory.peak").read_text())
    measured = {"arm": arm, "started": started, "formula_sha256": formula_hash, "solver_exit": code,
                "solver_seconds": duration, "solver_cutoff": cutoff, "cpu_microseconds": micros,
                "cpu_budget_seconds": budget["cpuSeconds"],
                "peak_bytes": peak, "proof_bytes": proof.stat().st_size if proof.is_file() else 0,
                "proof_sha256": sha(proof) if proof.is_file() else "none"}
    receipt = "".join(f"{key}={value}\n" for key, value in measured.items())
    with (output / "limits.txt").open("x", encoding="ascii") as stream:
        stream.write(receipt)
    print(receipt, end="")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("G440 run requires Python assertions")
    main()
