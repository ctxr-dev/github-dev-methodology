import { existsSync } from "node:fs";
import { join } from "node:path";
import { STALE_EXIT, staleMessage } from "../leases/chain.mjs";
import { newRecord } from "../leases/record.mjs";
import { NamingError } from "../naming/errors.mjs";
import { EXIT } from "../output.mjs";
import { worktreesDir } from "../paths.mjs";
import { renderedBranch } from "./branch-names.mjs";
import { claimTrackerIssue } from "./claim.mjs";
import { copyIntoWorktree } from "./copy-list.mjs";
import { mergedEvidence } from "./evidence.mjs";
import { defaultRefOf, listWorktrees } from "./git.mjs";
import { stateRecord } from "./kit.mjs";
import { branchLabel, checkRefName, folderOf, isCalmerLock, lockReasonOf } from "./names.mjs";
import { contextLineOf, detachedPlan, ownKeyPath, ownRulesMode } from "./own-rules.mjs";
import { listPins } from "./pin.mjs";
import { needsRepair, repairKey, vanished } from "./repair.mjs";
import { real } from "./repository.mjs";
import { startReadiness } from "./start-readiness.mjs";

export const fail = (exit, ...lines) => ({ exit, lines, errors: lines.map((message) => ({ message })) });
export const leaseLine = (record) => `lease: ${record.key} ${record.state} by ${record.client} session ${record.session_id} at ${record.path} (epoch ${record.epoch})`;
const at = (worktrees, path) => worktrees.find((item) => real(item.path) === real(path)) ?? null;
const gitReason = (stderr) => {
  const lines = String(stderr).split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /^(?:fatal|error):/.test(line)) ?? lines.at(-1) ?? "";
};

const resurrectionMessage = (key, branch) => `${key} was already merged on ${branch} and is never resurrected: ask for ${key}-2`;

const heldElsewhere = (key, head, gone) => (gone
  ? `${key} is held by ${head.client} session ${head.session_id} and its folder ${head.path} is gone: that session runs calmer work ${key} to make the folder again, or calmer release ${key}`
  : `${key} is held by ${head.client} session ${head.session_id} at ${head.path}: run calmer adopt ${key} to take it over`);

function prunedBranchOf(kit, chain) {
  const cwd = kit.repository.root;
  const gone = (name) => kit.git.text(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${name}`]) === null && listPins(kit.git, cwd, name).length > 0;
  const head = chain.head;
  const names = chain.records.filter((record) => record.state === "pruning" || record === head && record.state === "released").map((record) => record.branch).filter((name) => name !== null);
  return names.find(gone) ?? null;
}

async function refuseResurrection(kit, chain, wanted) {
  if (chain.head === null) return null;
  const pruned = prunedBranchOf(kit, chain);
  if (pruned !== null) return resurrectionMessage(chain.head.key, pruned);
  const cwd = kit.repository.root;
  const tip = wanted === null ? null : kit.git.text(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${wanted}`]);
  if (tip === null) return null;
  const merged = await mergedEvidence({ git: kit.git, cwd, branch: wanted, tip, defaultRef: defaultRefOf(kit.git, cwd), provider: kit.evidence });
  return merged.merged ? resurrectionMessage(chain.head.key, wanted) : null;
}

function addArguments({ key, branch, path, base, branchExists }) {
  const lock = ["worktree", "add", "--lock", "--reason", lockReasonOf(key)];
  return branchExists ? [...lock, "--end-of-options", path, branch] : [...lock, "-b", branch, "--end-of-options", path, base];
}

const overStaleEntry = (args) => ["worktree", "add", "-f", "-f", ...args.slice(2)];

async function settle(kit, dir, head, state, extra = {}) {
  const record = newRecord(stateRecord(kit, head, { state, ...extra }));
  return kit.chains.append(dir, { head, record });
}

function sayWhyGitRefused(message, branch, worktrees) {
  const other = branch === null ? undefined : worktrees.find((item) => item.branch === branch);
  if (other !== undefined && /already (?:checked out|used by worktree)/.test(message)) return `the branch ${branch} is checked out in ${other.path}, which another tool made: use that worktree or choose another branch`;
  return gitReason(message);
}

const copyLines = (copied) => [
  ...copied.refused.map((item) => `not copied: ${item.entry} (${item.reason})`),
  ...copied.unsupported.map((line) => `not copied: ${line} (.worktreeinclude patterns are not supported)`),
];

async function packLinesOf(kit, { key, path, briefFile }) {
  if (typeof kit.contextPack !== "function") return [];
  return (await kit.contextPack(briefFile === null ? { key, path } : { key, path, briefFile })) ?? [];
}

function place(kit, { key, head, wanted, plan, ownRules, worktrees }) {
  const { chains, repository: repo } = kit;
  const leasedHeads = chains.summary(repo.identity).map((summary) => summary.head).filter((item) => item !== null && item.key !== key && item.state !== "released");
  const elsewhere = wanted === null ? undefined : worktrees.find((item) => item.branch === wanted && (head === null || real(item.path) !== real(head.path)));
  if (elsewhere !== undefined) {
    const owner = leasedHeads.find((item) => real(item.path) === real(elsewhere.path));
    return { failure: fail(EXIT.error, owner === undefined ? `the branch ${wanted} is checked out in ${elsewhere.path}, which another tool made: use that worktree or choose another branch` : `the branch ${wanted} is the branch of ${owner.key}: one branch has one key`) };
  }
  const path = plan?.path ?? (ownRules ? ownKeyPath(kit, key) : join(worktreesDir(kit.home, repo.identity), folderOf(wanted)));
  const present = at(worktrees, path);
  if (existsSync(path) && present === null) return { failure: fail(EXIT.error, `the folder ${path} exists and is not a worktree`) };
  const holder = leasedHeads.find((item) => real(item.path) === real(path));
  if (holder !== undefined) return { failure: fail(EXIT.error, `the folder ${path} is the worktree of ${holder.key}: choose another branch name`) };
  const owned = head !== null && real(head.path) === real(path);
  if (present !== null && !owned && present.branch !== wanted) return { failure: fail(EXIT.error, `the folder ${path} holds the worktree of ${present.branch ?? "a detached head"}: choose another branch name`) };
  return { path, present };
}

function ownRulesOf(kit) {
  try {
    return { ownRules: ownRulesMode(kit) };
  } catch (error) {
    if (error instanceof NamingError) return { failure: fail(EXIT.usage, `calmer: ${error.message}`) };
    throw error;
  }
}

function planDetached(kit, { key, base }) {
  try {
    return { plan: detachedPlan(kit, { key, base: base ?? defaultRefOf(kit.git, kit.repository.root) ?? "HEAD" }) };
  } catch (error) {
    if (error instanceof NamingError) return { failure: fail(EXIT.usage, error.message) };
    throw error;
  }
}

async function workKeyless(kit, { base, listed }) {
  const { git, repository: repo } = kit;
  const planned = planDetached(kit, { key: null, base });
  if (planned.failure) return planned.failure;
  const { plan } = planned;
  const added = git.run(repo.root, plan.args);
  if (added.status !== 0) return fail(EXIT.error, gitReason(added.stderr));
  const copied = copyIntoWorktree({ atomic: kit.atomic, sourceRoot: repo.mainRoot, destRoot: plan.path, listed });
  const lines = [`worktree: ${plan.path}`, "no lease: this worktree has no work key", ...copyLines(copied), plan.contextLine];
  return { exit: EXIT.ok, lines, data: { lease: null, path: plan.path, detached: true, contextLine: plan.contextLine, copied: copied.copied } };
}

export async function work(kit, { key = null, branch = null, base = null, briefFile = null, listed = [], confirm = false, type = null, title = null }) {
  const { git, chains, repository: repo } = kit;
  const mode = ownRulesOf(kit);
  if (mode.failure) return mode.failure;
  const { ownRules } = mode;
  if (key === null) return ownRules ? workKeyless(kit, { base, listed }) : fail(EXIT.usage, "calmer: a work key is needed unless your own rules name the branch");
  const dir = chains.dirOf(repo.identity, key);
  let chain = chains.read(dir);
  if (needsRepair(chain.head)) {
    await repairKey(kit, key);
    chain = chains.read(dir);
  }
  const head = chain.head;
  const worktrees = listWorktrees(git, repo.root);
  const live = head !== null && head.state !== "released";
  if (live && head.session_id !== kit.holder.holder) return fail(EXIT.needsUser, heldElsewhere(key, head, head.state === "held" && vanished(head, worktrees)));
  if (needsRepair(head)) return fail(STALE_EXIT, staleMessage(key));
  if (!ownRules && head?.branch && branch !== null && branch !== head.branch) return fail(EXIT.error, `${key} already has the branch ${head.branch}: one key has one branch`);
  if (live && !vanished(head, worktrees)) {
    const contextLine = ownRules ? contextLineOf(kit, key) : null;
    const pack = await packLinesOf(kit, { key, path: head.path, briefFile });
    return { exit: EXIT.ok, lines: [leaseLine(head), `worktree: ${head.path}`, ...(contextLine === null ? [] : [contextLine]), ...pack], data: { lease: head, reused: true, contextLine } };
  }
  const ready = await startReadiness(kit, key, { confirm, briefFile });
  if (ready.refused !== undefined) return fail(EXIT.notReady, ...ready.refused);
  if (ready.asks !== undefined) return fail(EXIT.needsUser, ...ready.asks);
  const named = ownRules ? branch : (branch ?? head?.branch ?? null);
  const detached = ownRules && named === null;
  const rendered = detached || named !== null ? { branch: named } : await renderedBranch(kit, { key, type, title });
  if (rendered.problem !== undefined) return fail(EXIT.usage, rendered.problem);
  const wanted = rendered.branch;
  const problem = wanted === null ? null : checkRefName(wanted);
  if (problem !== null) return fail(EXIT.usage, problem);
  const resurrected = await refuseResurrection(kit, chain, wanted ?? head?.branch ?? null);
  if (resurrected !== null) return fail(EXIT.error, resurrected);
  const planned = detached ? planDetached(kit, { key, base }) : { plan: null };
  if (planned.failure) return planned.failure;
  const placed = place(kit, { key, head, wanted, plan: planned.plan, ownRules, worktrees });
  if (placed.failure) return placed.failure;
  const { path, present } = placed;
  const claimed = await claimTrackerIssue(kit, key, { confirm });
  if (claimed.refused !== undefined) return fail(EXIT.notReady, ...claimed.refused);
  if (claimed.asks !== undefined) return fail(EXIT.needsUser, ...claimed.asks);
  const claim = newRecord({ key, branch: wanted, path, commonDir: repo.commonDir, epoch: (head?.epoch ?? 0) + 1, state: "creating", client: kit.holder.client, sessionId: kit.holder.holder, now: kit.now(), creator: kit.creator() });
  if (!(await chains.append(dir, { head, record: claim })).ok) return fail(STALE_EXIT, staleMessage(key));
  const stale = present !== null && !existsSync(path);
  let added = { status: 0, stderr: "" };
  if (present === null || stale) {
    const branchExists = wanted !== null && git.ok(repo.root, ["rev-parse", "--verify", "--quiet", `refs/heads/${wanted}`]);
    const args = planned.plan?.args ?? addArguments({ key, branch: wanted, path, base: base ?? defaultRefOf(git, repo.root) ?? "HEAD", branchExists });
    added = git.run(repo.root, stale ? overStaleEntry(args) : args);
  } else if (!present.locked) git.run(repo.root, ["worktree", "lock", "--reason", lockReasonOf(key), "--", path]);
  if (added.status !== 0) {
    await settle(kit, dir, claim, "released");
    return fail(EXIT.error, sayWhyGitRefused(added.stderr, wanted, worktrees));
  }
  const held = await settle(kit, dir, claim, "held");
  if (!held.ok) return fail(STALE_EXIT, staleMessage(key));
  const copied = copyIntoWorktree({ atomic: kit.atomic, sourceRoot: repo.mainRoot, destRoot: path, listed });
  const contextLine = ownRules ? contextLineOf(kit, key) : null;
  const lines = [...(ready.lines ?? []), ...claimed.lines, leaseLine(held.record), ...(wanted === null ? [] : [`branch: ${wanted}`]), `worktree: ${path}`, ...copyLines(copied), ...(contextLine === null ? [] : [contextLine])];
  const pack = await packLinesOf(kit, { key, path, briefFile });
  return { exit: EXIT.ok, lines: [...lines, ...pack], data: { lease: held.record, copied: copied.copied, detached, contextLine } };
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
  if (needsRepair(head)) return fail(STALE_EXIT, staleMessage(key));
  const tree = at(listWorktrees(git, repo.root), head.path);
  const observed = tree?.branch ?? head.branch;
  const lines = observed !== head.branch ? [`branch changed: ${branchLabel(head.branch)} to ${branchLabel(observed)}`] : [];
  const written = await settle(kit, dir, head, "released", { branch: observed });
  if (!written.ok) return fail(STALE_EXIT, staleMessage(key));
  const unlocked = tree !== null && tree.locked && isCalmerLock(tree.lockReason) ? git.ok(repo.root, ["worktree", "unlock", "--", head.path]) : false;
  lines.push(`released ${key}${unlocked ? " and unlocked its worktree" : ""}`);
  return { exit: EXIT.ok, lines, data: { lease: written.record, unlocked } };
}
