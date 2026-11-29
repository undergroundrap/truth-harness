import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { it } from "vitest";

it("keeps the public coverage page synchronized with the catalogs and evidence files", () => {
  const script = fileURLToPath(new URL("./evidence-coverage.mjs", import.meta.url));
  execFileSync(process.execPath, [script, "--check"], { stdio: "pipe" });
});
