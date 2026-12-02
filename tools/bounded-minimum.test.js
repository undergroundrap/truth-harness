import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { it } from "vitest";

const python = process.platform === "win32" ? "python" : "python3";
const runtime = spawnSync(python, ["-c", "import sys; sys.exit(sys.version_info < (3, 11))"]);
const script = fileURLToPath(new URL("./bounded-minimum/test_minimum.py", import.meta.url));

it.skipIf(runtime.status !== 0 && process.env.TRUTH_HARNESS_CONTAINER !== "1")(
  "checks bounded-minimum coverage, missing evidence, and exact-body bindings",
  () => execFileSync(python, ["-B", script], { stdio: "pipe" })
);
