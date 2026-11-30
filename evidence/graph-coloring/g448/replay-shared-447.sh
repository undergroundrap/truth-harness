set -eu
cd /input
printf '%s  %s\n' 2fd1ff371d8d22f1a6a7a97c9d3dc89ec68d5ac8ee3695fd0823e068e49e97c3 shared-447.cnf | sha256sum -c
printf '%s  %s\n' 35cf10d01d0bcef757a82a93e016a0ebc478a7a51e3275ea95998d848df81035 plan.json | sha256sum -c
printf '%s  %s\n' a5770e4279edc02c212abb6cfb185ed8f789400effb655bf72c6afecc6afb7d5 /tools/cadical | sha256sum -c
ulimit -f 524288
solver=0
checker=not-run
begin=$(date +%s)
timeout -k 3s 90s /tools/cadical --forcephase --scorefactor=950 --sat --lrat --binary=false shared-447.cnf /out/proof.lrat > /out/solver.log 2>&1 || solver=$?
solve_seconds=$(($(date +%s) - begin))
if test "$solver" -eq 20; then
  printf '%s  %s\n' 4391d7029e33d3f6f6d985e2482192ddb10be8ea4f80aaeac4a00513593c53e2 /tools/lsr-check | sha256sum -c
  checker=0
  timeout -k 3s 180s /tools/lsr-check -s shared-447.cnf /out/proof.lrat > /out/lsr-check.log 2>&1 || checker=$?
  if test "$checker" -eq 0 && ! grep -qx 's VERIFIED UNSAT' /out/lsr-check.log; then
    checker=unverified
  fi
fi
printf 'solver_exit=%s\nchecker_exit=%s\nsolver_wall_seconds=%s\ncgroup_peak_bytes=%s\n' "$solver" "$checker" "$solve_seconds" "$(cat /sys/fs/cgroup/memory.peak)" | tee /out/limits.txt
