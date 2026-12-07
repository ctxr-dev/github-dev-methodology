import { createChains } from "../leases/chain.mjs";
import { holderOf } from "../leases/holder.mjs";
import { createGit } from "./git.mjs";
import { resolveRepository } from "./repository.mjs";

export function processStart(exec, pid) {
  const result = exec.run("ps", ["-o", "lstart=", "-p", String(pid)]);
  const text = result.status === 0 ? result.stdout.trim() : "";
  return text === "" ? null : text;
}

export function createKit(runtime) {
  const git = createGit({ exec: runtime.exec });
  const chains = createChains({ atomic: runtime.atomic, home: runtime.home, fsType: runtime.fsType, masker: runtime.masker });
  const own = Object.defineProperties({}, Object.getOwnPropertyDescriptors(runtime));
  return Object.freeze(Object.assign(own, {
    git,
    chains,
    holder: holderOf(runtime.session),
    clientSession: Object.hasOwn(runtime, "clientSession") ? runtime.clientSession : runtime.session,
    now: runtime.now ?? Date.now,
    repository: resolveRepository({ git, cwd: runtime.cwd }),
    creator: () => ({ pid: process.pid, start: processStart(runtime.exec, process.pid) ?? "unknown" }),
  }));
}

export const stateRecord = (kit, head, fields) => ({
  key: head.key, branch: head.branch, path: head.path, commonDir: head.common_dir, client: kit.holder.client, sessionId: kit.holder.holder, now: kit.now(), epoch: head.epoch + 1, ...fields,
});
