import { existsSync } from "node:fs";
import { join } from "node:path";
import { rulesPath } from "../init/codex-rules.mjs";

function rulesFileVar({ account, env, exists }) {
  if (typeof account !== "string" || account === "") return {};
  const path = rulesPath({ account, env });
  return exists(path) ? { rules_file: path } : {};
}

export const driftVars = ({ skillDir, account, env = {}, exists = existsSync }) => ({ plugin_root: join(skillDir, "..", ".."), ...rulesFileVar({ account, env, exists }) });
