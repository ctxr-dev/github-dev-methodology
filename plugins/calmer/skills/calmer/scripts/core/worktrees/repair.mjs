import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { newRecord } from "../leases/record.mjs";
import { processStart, stateRecord } from "./kit.mjs";
import { lockReasonOf } from "./names.mjs";
import { listPins } from "./pin.mjs";
import { listWorktrees } from "./git.mjs";
import { real } from "./repository.mjs";

export const VANISHED = "worktree vanished while the lease was held";
export const needsRepair = (head) => head !== null && (head.state === "pruning" || head.state === "creating");

export const vanished = (head, trees) => !existsSync(head.path) || !trees.some((item) => real(item.path) === real(head.path));

export function vanishedAlert(kit, head) {
  const pin = head.branch === null ? undefined : listPins(kit.git, kit.repository.root, head.branch).at(-1);
  return `${head.key}: ${VANISHED}${pin ? `; newest pin ${pin.ref}` : ""}`;
}

const tipOf = (kit, branch) => (branch === null ? null : kit.git.text(kit.repository.root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]));
const holderOf = (record) => (record === undefined ? {} : { client: record.client, sessionId: record.session_id });
const write = (kit, dir, head, state, previous) => kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, { state, ...holderOf(previous) })) });

function creatorAlive(kit, head) {
  const start = processStart(kit.exec, head.creator_pid);
  if (start === null) return false;
  return head.creator_start === "unknown" || start === head.creator_start;
}

function quarantineHead(kit, dir, head) {
  const file = join(dir, `${head.epoch}.json`);
  const digest = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
  kit.atomic.copyFileKind("lease-quarantine", file, `${file}.abandoned-${digest}`);
  kit.atomic.removeKind("lease", file);
}

async function repairPruning(kit, dir, chain, result) {
  const head = chain.head;
  if (creatorAlive(kit, head)) return;
  const previous = chain.records.slice(0, -1).findLast((record) => record.state === "held" || record.state === "released");
  const registered = listWorktrees(kit.git, kit.repository.root).find((item) => real(item.path) === real(head.path));
  if (registered !== undefined) {
    if (!registered.locked) kit.git.run(kit.repository.root, ["worktree", "lock", "--reason", lockReasonOf(head.key), "--", head.path]);
    await write(kit, dir, head, previous?.state ?? "released", previous);
    result.actions.push(`${head.key}: a prune that never got past the pin was undone and the worktree is locked again`);
    return;
  }
  const pin = head.branch === null ? null : (listPins(kit.git, kit.repository.root, head.branch).at(-1) ?? null);
  const tip = tipOf(kit, head.branch);
  if (pin === null) {
    result.alerts.push(`${head.key}: ${VANISHED}`);
    await write(kit, dir, head, "released", previous);
    return;
  }
  if (tip === null || tip === pin.sha) {
    if (tip !== null) kit.git.run(kit.repository.root, ["branch", "-D", "--", head.branch]);
    await write(kit, dir, head, "released", previous);
    result.actions.push(`${head.key}: the prune was finished after its pin ${pin.ref}`);
    return;
  }
  await write(kit, dir, head, "released", previous);
  result.alerts.push(`${head.key}: the branch ${head.branch} moved after the pin ${pin.ref}, so it was kept`);
}

function repairCreating(kit, dir, head, result) {
  if (creatorAlive(kit, head)) return;
  quarantineHead(kit, dir, head);
  const registered = listWorktrees(kit.git, kit.repository.root).some((item) => real(item.path) === real(head.path));
  result.actions.push(`${head.key}: a creating record whose creator is gone was quarantined`);
  if (registered) result.untracked.push(head.path);
}

export async function repairKey(kit, key) {
  const dir = kit.chains.dirOf(kit.repository.identity, key);
  const chain = kit.chains.read(dir);
  const result = { key, actions: [], alerts: [], untracked: [] };
  if (!needsRepair(chain.head)) {
    if (chain.head?.state === "held" && vanished(chain.head, listWorktrees(kit.git, kit.repository.root))) result.alerts.push(vanishedAlert(kit, chain.head));
    return result;
  }
  if (chain.head.state === "pruning") await repairPruning(kit, dir, chain, result);
  else repairCreating(kit, dir, chain.head, result);
  return result;
}

export async function repairAll(kit) {
  const results = [];
  for (const key of kit.chains.keys(kit.repository.identity)) {
    const result = await repairKey(kit, key);
    if (result.actions.length + result.alerts.length + result.untracked.length > 0) results.push(result);
  }
  return results;
}
