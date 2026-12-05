import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { guarded, runMain } from "../gate/cli.mjs";
import { GateError } from "../gate/errors.mjs";

export const DEV_COMMAND = "npm run dev:calmer";
export const ENTRY = join(import.meta.dirname, "..", "..", "..", "plugins", "calmer", "skills", "calmer", "scripts", "calmer.mjs");

function execute(argv, io, { run = spawnSync } = {}) {
  const result = run(process.execPath, [ENTRY, ...argv], { cwd: io.cwd, env: io.env, stdio: "inherit" });
  if (result.error) throw new GateError(`${DEV_COMMAND} stopped: ${result.error.message}`);
  if (result.status === null) throw new GateError(`${DEV_COMMAND} stopped: calmer ended on ${result.signal}`);
  return result.status;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
