import { isAbsolute, join } from "node:path";
import { isExecutable } from "../../gate/client-ancestor.mjs";
import { GateError } from "../../gate/errors.mjs";
import { accountHome, repoStateDir } from "../../gate/state.mjs";

export class LockedToolError extends Error {
  constructor(message) {
    super(message);
    this.name = "LockedToolError";
  }
}

function stateFolder(root, env) {
  if (env.GATE_STATE_DIR !== undefined) {
    if (!isAbsolute(env.GATE_STATE_DIR)) throw new LockedToolError(`GATE_STATE_DIR must be an absolute path: ${env.GATE_STATE_DIR}`);
    return env.GATE_STATE_DIR;
  }
  try {
    return repoStateDir(root, accountHome(env));
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    throw new LockedToolError(`cannot find the state folder of ${root} to look for the locked tools (${error.message}); the gate passes it in GATE_STATE_DIR`);
  }
}

export function lockedBinary(root, tool, env = process.env) {
  const bin = join(stateFolder(root, env), "tools", tool, "node_modules", ".bin", tool);
  if (!isExecutable(bin)) {
    throw new LockedToolError(`${tool} is not installed from its lockfile: ${bin} is missing or not executable. Run npm run dev:bootstrap in your own terminal; npm run bootstrap:check prints the install command.`);
  }
  return bin;
}
