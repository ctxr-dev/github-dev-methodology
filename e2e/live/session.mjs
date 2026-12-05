import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installShim, shimEnvironment } from "../../tests/helpers/live-guard.mjs";
import { findOnPath } from "../../tests/tools/gate/client-ancestor.mjs";

const GH_BUFFER = 64 * 1024 * 1024;
const GH_TIMEOUT_MS = 120_000;

export function openShim({ env, shapes }) {
  const realGh = findOnPath("gh", env.PATH ?? "");
  if (realGh === null) return { problem: "gh is not on PATH, so the live run cannot start" };
  const dir = mkdtempSync(join(tmpdir(), "e2e-live-"));
  const shim = installShim({ dir, realGh, ...(shapes === undefined ? {} : { shapes }) });
  const callEnv = { ...env, ...shimEnvironment({ shimDir: shim.shimDir, extra: shim.env }) };
  const shimmedGh = join(shim.shimDir, "gh");
  return {
    runGh(args, { input } = {}) {
      const result = spawnSync(shimmedGh, args, { env: callEnv, encoding: "utf8", maxBuffer: GH_BUFFER, timeout: GH_TIMEOUT_MS, ...(input === undefined ? {} : { input }) });
      return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr || result.error?.message || "" };
    },
    decisions: shim.decisions,
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}
