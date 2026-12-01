import childProcess from "node:child_process";
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";

export const CALL_ENV = "E2E_GH_CALL";
export const STAMPS_ENV = "E2E_GH_STAMPS";

export function stampGhCalls(env = process.env) {
  const file = env[STAMPS_ENV];
  if (!file) throw new Error(`${STAMPS_ENV} names no file for the gh call stamps`);
  const spawnSync = childProcess.spawnSync;
  let sequence = 0;
  childProcess.spawnSync = (command, args, options) => {
    if (basename(String(command)) !== "gh" || options?.env === undefined) return spawnSync(command, args, options);
    sequence += 1;
    const call = `${process.pid}-${sequence}`;
    const dispatched = Date.now();
    const result = spawnSync(command, args, { ...options, env: { ...options.env, [CALL_ENV]: call } });
    appendFileSync(file, `${JSON.stringify({ call, dispatched, returned: Date.now() })}\n`);
    return result;
  };
  syncBuiltinESMExports();
}
