import { DECISIONS } from "../launcher-contract.mjs";
import { holderOf, sameHolder } from "../leases/holder.mjs";
import { createGit } from "../worktrees/git.mjs";
import { leaseForPath, real, resolveRepository } from "../worktrees/repository.mjs";
import { liveHeads } from "./leases.mjs";
import { FENCE_REASONS } from "./reasons.mjs";
import { aimedFolders } from "./shell.mjs";
import { absoluteOf, folderOfFile, folderOfFolder } from "./target.mjs";

export const FENCED_CLIENTS = Object.freeze(["claude", "omp"]);
export const WRITE_FENCE_KEY = "permissions.write_fence";

export const fenceIsOn = (config) => config?.[WRITE_FENCE_KEY] !== false;

function shellFolders(call) {
  if (typeof call.text !== "string" || typeof call.cwd !== "string") return [];
  return aimedFolders(call.text, call.cwd).map(folderOfFolder);
}

function fileFolders(call) {
  if (!Array.isArray(call.paths)) return [];
  return call.paths.filter((path) => typeof path === "string" && path !== "").map((path) => absoluteOf(path, call.cwd)).filter((path) => path !== null).map(folderOfFile);
}

function folderTargets(call) {
  const found = call.kind === "shell" ? shellFolders(call) : call.kind === "file" ? fileFolders(call) : [];
  return found.filter((folder) => folder !== null);
}

function judgeFolder(folder, { heads, git, holder }) {
  const repo = resolveRepository({ git, cwd: folder });
  if (repo === null) return null;
  const leases = heads.filter((head) => real(head.common_dir) === repo.commonDir);
  if (leases.length === 0) return null;
  if (repo.isMain) return FENCE_REASONS.main;
  const lease = leaseForPath(leases, { path: repo.root, commonDir: repo.commonDir });
  return lease === null || sameHolder(lease, holder) ? null : FENCE_REASONS.session;
}

export async function judgeFence({ client, call, ports }) {
  if (!FENCED_CLIENTS.includes(client) || !fenceIsOn(ports.config) || typeof ports.home !== "string") return null;
  const heads = liveHeads(ports.home);
  const folders = heads.length === 0 ? [] : folderTargets(call);
  if (folders.length === 0) return null;
  const scope = { heads, git: createGit({ exec: ports.exec }), holder: holderOf({ client, id: call.sessionId ?? "", agentKind: call.agentKind, parentId: call.parentSessionId }) };
  for (const folder of folders) {
    const reason = judgeFolder(folder, scope);
    if (reason !== null) return { d: DECISIONS.deny, r: reason };
  }
  return null;
}
