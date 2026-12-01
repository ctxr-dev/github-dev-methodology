import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { judgeFence } from "../../../plugins/calmer/skills/calmer/scripts/core/fence/index.mjs";
import { work } from "../../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { SESSION_A, SESSION_B, git as sh, makeEnv } from "../../worktrees/lib/env.mjs";

export { SESSION_A, SESSION_B, sh };

const FILE_TOOLS = { claude: "Edit", omp: "edit" };
const SHELL_TOOLS = { claude: "Bash", omp: "bash" };

export function fenceEnv(t) {
  const env = makeEnv(t);

  async function lease(session, key, branch) {
    const kit = env.kit(session);
    const made = await work(kit, { key, branch });
    assert.equal(made.exit, 0, made.lines.join("\n"));
    return kit.chains.read(kit.chains.dirOf(kit.repository.identity, key)).head.path;
  }

  const file = (root, name, text = "x\n") => {
    const full = join(root, name);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
    return full;
  };

  const ports = (over = {}) => ({ home: env.home, exec: env.exec, now: () => env.clock.now, config: {}, ...over });
  const callOf = (over) => ({ name: null, fields: null, mode: null, hasUI: null, cwd: env.repo, sessionId: SESSION_A.id, ...over });
  const fileCall = (client, paths, over = {}) => callOf({ tool: FILE_TOOLS[client], kind: "file", text: null, paths, ...over });
  const shellCall = (client, text, over = {}) => callOf({ tool: SHELL_TOOLS[client], kind: "shell", text, paths: [], ...over });
  const judge = (client, call, over = {}) => judgeFence({ client, payload: {}, call, ports: ports(over) });
  const edit = (client, path, over = {}, ported = {}) => judge(client, fileCall(client, [path], over), ported);
  const shell = (client, text, over = {}, ported = {}) => judge(client, shellCall(client, text, over), ported);

  return { ...env, lease, file, judge, edit, shell, callOf, fileCall, shellCall, ports, link: (target, path) => symlinkSync(target, path) };
}
