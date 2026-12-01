import { spawn, spawnSync } from "node:child_process";
import { HANG_GUARD_MS } from "./sandbox.mjs";

export const HAS_OMP = spawnSync("omp", ["--version"], { encoding: "utf8" }).status === 0;

export function runAsync(command, args, { cwd, env, timeoutMs = HANG_GUARD_MS }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve({ status, signal, stdout, stderr });
    });
  });
}
