import { spawn } from "node:child_process";

export const CLIENT_TIMEOUT_MS = 300_000;
const OUTPUT_TAIL = 200_000;

export function launch(recipe, { timeoutMs = CLIENT_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const child = spawn(recipe.command, recipe.args, { cwd: recipe.cwd, env: recipe.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let output = "";
    let timedOut = false;
    const keep = (chunk) => {
      output = (output + chunk).slice(-OUTPUT_TAIL);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: null, output: `${output}${error.message}`, timedOut });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, output, timedOut });
    });
  });
}
