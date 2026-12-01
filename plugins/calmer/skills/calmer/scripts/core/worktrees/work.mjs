import { existsSync } from "node:fs";
import { join } from "node:path";
import { STALE_EXIT, staleMessage } from "../leases/chain.mjs";
import { newRecord } from "../leases/record.mjs";
import { EXIT } from "../output.mjs";
import { worktreesDir } from "../paths.mjs";
import { copyIntoWorktree } from "./copy-list.mjs";
import { mergedEvidence } from "./evidence.mjs";
import { defaultRefOf, listWorktrees } from "./git.mjs";
import { stateRecord } from "./kit.mjs";
import { checkRefName, folderOf, isCalmerLock, lockReasonOf } from "./names.mjs";
import { needsRepair, repairKey } from "./repair.mjs";
import { real } from "./repository.mjs";

export const fail = (exit, ...lines) => ({ exit, lines, errors: lines.map((message) => ({ message })) });
export const leaseLine = (record) => `lease: ${record.key} ${record.state} by ${record.client} session ${record.session_id} at ${record.path} (epoch ${record.epoch})`;
const at = (worktrees, path) => worktrees.find((item) => real(item.path) === real(path)) ?? null;

async function refuseResurrection(kit, head, wanted) {
  const cwd = kit.repository.root;
  const tip = kit.git.text(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${wanted}`]);
  if (head === null || tip === null) return null;
  const merged = await mergedEvidence({ git: kit.git, cwd, branch: wanted, tip, defaultRef: defaultRefOf(kit.git, cwd), provider: kit.evidence });
  return merged.merged ? `${head.key} was already merged on ${wanted} and is never resurrected: ask for ${head.key}-2` : null;
}

function addArguments({ key, branch, path, base, branchExists }) {
  const lock = ["worktree", "add", "--lock", "--reason", lockReasonOf(key)];
  return branchExists ? [...lock, "--end-of-options", path, branch] : [...lock, "-b", branch, "--end-of-options", path, base];
}

async function settle(kit, dir, head, state, extra = {}) {
  const record = newRecord(stateRecord(kit, head, { state, ...extra }));
  return kit.chains.append(dir, { head, record });
}

function sayWhyGitRefused(message, branch, worktrees) {
  const other = worktrees.find((item) => item.branch === branch);
  if (other !== undefined && /already (?:checked out|used by worktree)/.test(message)) return `the branch ${branch} is checked out in ${other.path}, which another tool made: use that worktree or choose another branch`;
  return message.trim().split("\n")[0];
}

export async function work(kit, { key, branch = null, base = null, listed = [] }) {
  const { git, chains, repository: repo } = kit;
  const dir = chains.dirOf(repo.identity, key);
  let chain = chains.read(dir);
  if (needsRepair(chain.head)) {
    await repairKey(kit, key);
    chain = chains.read(dir);
  }
  const head = chain.head;
  const worktrees = listWorktrees(git, repo.root);
  if (head !== null && head.state !== "released") {
    if (head.session_id !== kit.holder.holder) return fail(EXIT.needsUser, `${key} is held by ${head.client} session ${head.session_id} at ${head.path}: run calmer adopt ${key} to take it over`);
    if (at(worktrees, head.path) !== null) return { exit: EXIT.ok, lines: [leaseLine(head), `worktree: ${head.path}`], data: { lease: head, reused: true } };
  }
  if (head?.branch && branch !== null && branch !== head.branch) return fail(EXIT.error, `${key} already has the branch ${head.branch}: one key has one branch`);
  const wanted = branch ?? head?.branch ?? kit.branchFor?.(key) ?? key.toLowerCase();
  const problem = checkRefName(wanted);
  if (problem !== null) return fail(EXIT.usage, problem);
  const resurrected = await refuseResurrection(kit, head, wanted);
  if (resurrected !== null) return fail(EXIT.error, resurrected);
  const leasedHeads = chains.summary(repo.identity).map((summary) => summary.head).filter((item) => item !== null && item.key !== key && item.state !== "released");
  const elsewhere = worktrees.find((item) => item.branch === wanted && (head === null || real(item.path) !== real(head.path)));
  if (elsewhere !== undefined) {
    const owner = leasedHeads.find((item) => real(item.path) === real(elsewhere.path));
    return fail(EXIT.error, owner === undefined ? `the branch ${wanted} is checked out in ${elsewhere.path}, which another tool made: use that worktree or choose another branch` : `the branch ${wanted} is the branch of ${owner.key}: one branch has one key`);
  }
  const path = join(worktreesDir(kit.home, repo.identity), folderOf(wanted));
  const present = at(worktrees, path);
  if (existsSync(path) && present === null) return fail(EXIT.error, `the folder ${path} exists and is not a worktree`);
  const holder = leasedHeads.find((item) => real(item.path) === real(path));
  if (holder !== undefined) return fail(EXIT.error, `the folder ${path} is the worktree of ${holder.key}: choose another branch name`);
  if (present !== null && present.branch !== wanted) return fail(EXIT.error, `the folder ${path} holds the worktree of ${present.branch ?? "a detached head"}: choose another branch name`);
  const claim = newRecord({ key, branch: wanted, path, commonDir: repo.commonDir, epoch: (head?.epoch ?? 0) + 1, state: "creating", client: kit.holder.client, sessionId: kit.holder.holder, now: kit.now(), creator: kit.creator() });
  if (!(await chains.append(dir, { head, record: claim })).ok) return fail(STALE_EXIT, staleMessage(key));
  const branchExists = git.ok(repo.root, ["rev-parse", "--verify", "--quiet", `refs/heads/${wanted}`]);
  let added = { status: 0, stderr: "" };
  if (present === null) added = git.run(repo.root, addArguments({ key, branch: wanted, path, base: base ?? defaultRefOf(git, repo.root) ?? "HEAD", branchExists }));
  else if (!present.locked) git.run(repo.root, ["worktree", "lock", "--reason", lockReasonOf(key), "--", path]);
  if (added.status !== 0) {
    await settle(kit, dir, claim, "released");
    return fail(EXIT.error, sayWhyGitRefused(added.stderr, wanted, worktrees));
  }
  const held = await settle(kit, dir, claim, "held");
  if (!held.ok) return fail(STALE_EXIT, staleMessage(key));
  const copied = copyIntoWorktree({ atomic: kit.atomic, sourceRoot: repo.mainRoot, destRoot: path, listed });
  const lines = [leaseLine(held.record), `branch: ${wanted}`, `worktree: ${path}`, ...copied.refused.map((item) => `not copied: ${item.entry} (${item.reason})`), ...copied.unsupported.map((line) => `not copied: ${line} (.worktreeinclude patterns are not supported)`)];
  const pack = typeof kit.contextPack === "function" ? await kit.contextPack({ key, path }) : null;
  return { exit: EXIT.ok, lines: [...lines, ...(pack ?? [])], data: { lease: held.record, copied: copied.copied } };
}

export async function release(kit, { key }) {
  const { git, chains, repository: repo } = kit;
  const dir = chains.dirOf(repo.identity, key);
  let chain = chains.read(dir);
  if (needsRepair(chain.head)) {
    await repairKey(kit, key);
    chain = chains.read(dir);
  }
  const head = chain.head;
  if (head === null || head.state === "released") return { exit: EXIT.ok, lines: [`${key} is not held`], data: { lease: head } };
  if (head.session_id !== kit.holder.holder) return fail(EXIT.needsUser, `${key} is held by ${head.client} session ${head.session_id}: only that session releases it, or run calmer adopt ${key}`);
  const tree = at(listWorktrees(git, repo.root), head.path);
  const observed = tree?.branch ?? head.branch;
  const lines = observed !== head.branch ? [`branch changed: ${head.branch} to ${observed}`] : [];
  const written = await settle(kit, dir, head, "released", { branch: observed });
  if (!written.ok) return fail(STALE_EXIT, staleMessage(key));
  const unlocked = tree !== null && tree.locked && isCalmerLock(tree.lockReason) ? git.ok(repo.root, ["worktree", "unlock", "--", head.path]) : false;
  lines.push(`released ${key}${unlocked ? " and unlocked its worktree" : ""}`);
  return { exit: EXIT.ok, lines, data: { lease: written.record, unlocked } };
}
