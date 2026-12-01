import { STALE_EXIT, staleMessage } from "../leases/chain.mjs";
import { newRecord } from "../leases/record.mjs";
import { EXIT } from "../output.mjs";
import { keyFromBranch } from "../work-key.mjs";
import { defaultRefOf, listWorktrees } from "./git.mjs";
import { lockReasonOf } from "./names.mjs";
import { ownKeyPath } from "./own-rules.mjs";
import { needsRepair, repairKey } from "./repair.mjs";
import { real } from "./repository.mjs";
import { fail, leaseLine } from "./work.mjs";

export function measure(kit, path, branch) {
  const { git } = kit;
  const defaultRef = defaultRefOf(git, path);
  const counts = defaultRef === null ? null : git.text(path, ["rev-list", "--left-right", "--count", `${defaultRef}...HEAD`]);
  const [behind, ahead] = counts === null ? [null, null] : counts.split(/\s+/).map(Number);
  const dirty = (git.text(path, ["status", "--porcelain"]) ?? "").split("\n").filter(Boolean).length;
  const commits = (git.text(path, ["log", "-3", "--format=%h %s"]) ?? "").split("\n").filter(Boolean);
  return { head: git.text(path, ["rev-parse", "--short", "HEAD"]), ahead, behind, dirty, commits, branch };
}

export const stateLines = (state, pull) => [
  `HEAD ${state.head}, ahead ${state.ahead ?? "unknown"}, behind ${state.behind ?? "unknown"}, ${state.dirty} dirty files`,
  ...state.commits.map((line) => `commit ${line}`),
  `pull request: ${pull === null ? "none found" : `${pull.state} ${pull.url ?? ""}`.trim()}${pull?.ci ? `, checks ${pull.ci}` : ""}`,
];

export function decide({ head, holder, tracked, pull, login, assignee }) {
  if (pull?.author && login && pull.author !== login) return { verdict: "refuse", why: `the pull request belongs to ${pull.author}, not to ${login}` };
  if (!tracked) return { verdict: "ask", why: "no lease exists for this worktree yet" };
  if (head.state === "released" || head.session_id === holder.holder) return { verdict: "silent", why: null };
  const why = [head.client !== holder.client ? `another client (${head.client}) holds it` : "another session holds it"];
  if (assignee && login && assignee !== login) why.push(`the work is assigned to ${assignee}; the default answer is no`);
  return { verdict: "ask", why: why.join("; ") };
}

function findTree(kit, key, head, trees, path) {
  if (head !== null) return trees.find((item) => real(item.path) === real(head.path)) ?? null;
  if (path !== null) return trees.find((item) => real(item.path) === real(path)) ?? null;
  return trees.find((item) => item.branch !== null && keyFromBranch(item.branch, kit.keyPattern)?.key === key) ?? trees.find((item) => real(item.path) === real(ownKeyPath(kit, key))) ?? null;
}

export async function adopt(kit, { key, epoch = null, confirm = false, path = null }) {
  const { chains, repository: repo, git } = kit;
  const dir = chains.dirOf(repo.identity, key);
  let chain = chains.read(dir);
  if (needsRepair(chain.head)) {
    await repairKey(kit, key);
    chain = chains.read(dir);
  }
  const head = chain.head;
  if (epoch !== null && (head?.epoch ?? 0) !== epoch) return fail(STALE_EXIT, staleMessage(key));
  const tree = findTree(kit, key, head, listWorktrees(git, repo.root), path);
  if (tree === null) return fail(EXIT.error, `nothing to adopt for ${key}: no worktree of it is registered`);
  const pull = typeof kit.evidence?.pullFor === "function" ? await kit.evidence.pullFor({ branch: tree.branch }) : null;
  const assignee = typeof kit.claims?.assignee === "function" ? await kit.claims.assignee({ key }) : null;
  const decision = decide({ head, holder: kit.holder, tracked: head !== null, pull, login: kit.login ?? null, assignee });
  if (decision.verdict === "refuse") return fail(EXIT.error, decision.why);
  const state = measure(kit, tree.path, tree.branch);
  const lines = stateLines(state, pull);
  const takeover = head !== null && head.state === "held" && head.session_id !== kit.holder.holder;
  if (decision.verdict === "ask" && !confirm) {
    return { exit: EXIT.needsUser, lines: [`adopt ${key}? ${decision.why}`, ...lines, "nothing changed: run calmer adopt again with --confirm after the owner says yes"], data: { asked: true, why: decision.why } };
  }
  const record = newRecord({
    key, branch: tree.branch ?? head?.branch ?? null, path: real(tree.path), commonDir: repo.commonDir, epoch: (head?.epoch ?? 0) + 1, state: "held",
    client: kit.holder.client, sessionId: kit.holder.holder, now: kit.now(),
  });
  const written = await chains.append(dir, { head, record });
  if (!written.ok) return fail(STALE_EXIT, staleMessage(key));
  if (!tree.locked) git.run(repo.root, ["worktree", "lock", "--reason", lockReasonOf(key), "--", tree.path]);
  const out = [leaseLine(written.record), ...lines];
  if (takeover) out.push("the previous session may still be running");
  return { exit: EXIT.ok, lines: out, data: { lease: written.record, takeover, measured: state } };
}
