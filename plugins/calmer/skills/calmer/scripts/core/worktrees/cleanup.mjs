import { existsSync } from "node:fs";
import { STALE_EXIT, removeGoneMarkers } from "../leases/chain.mjs";
import { newRecord } from "../leases/record.mjs";
import { EXIT, currentMasker } from "../output.mjs";
import { underLayout } from "./layout.mjs";
import { damagedStores, moveStoreAside } from "../request/store.mjs";
import { askSentence, buildPreview, readStoredPreview, verifyApply, writePreview } from "../preview.mjs";
import { dirSize } from "./foreign.mjs";
import { defaultRefOf, listWorktrees } from "./git.mjs";
import { mergedEvidence } from "./evidence.mjs";
import { stateRecord } from "./kit.mjs";
import { isCalmerLock, lockReasonOf } from "./names.mjs";
import { createPin, listPins } from "./pin.mjs";
import { leaseForPath, real } from "./repository.mjs";
import { fail } from "./work.mjs";

export const STATE_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const lines = (text) => (text ?? "").split("\n").filter(Boolean);
const releasedHere = (kit, item, head) => head !== null && head.state === "released" && !item.locked && head.branch === item.branch && underLayout(kit.home, kit.repository.identity, item.path);
const ignoredKey = (row) => row.ignored.map((item) => `${item.path}:${item.size}`).join("\n");

function ignoredSummary(kit, path) {
  const rows = lines(kit.git.text(path, ["status", "--porcelain", "--ignored"])).filter((line) => line.startsWith("!! ")).map((line) => line.slice(3).replace(/\/$/, ""));
  return rows.map((name) => ({ path: name, size: dirSize(`${path}/${name}`) }));
}

async function describe(kit, item, head, defaultRef) {
  const cwd = kit.repository.root;
  const evidence = await mergedEvidence({ git: kit.git, cwd, branch: item.branch, tip: item.head, defaultRef, provider: kit.evidence });
  if (!evidence.merged) return { kept: `not merged: ${evidence.reason}` };
  const dirty = lines(kit.git.text(item.path, ["status", "--porcelain"])).length;
  if (dirty > 0) return { kept: `dirty: ${dirty} files` };
  const unpushed = Number(kit.git.text(cwd, ["rev-list", "--count", `refs/heads/${item.branch}`, "--not", "--remotes"]) ?? 0);
  const ignored = ignoredSummary(kit, item.path);
  const size = dirSize(item.path);
  return { row: { repo: kit.repository.id, key: head.key, branch: item.branch, path: item.path, headSha: item.head, evidence: evidence.via, size, dirty, unpushed, lease: `${head.state}@${head.epoch}`, leaseEpoch: head.epoch, ignored } };
}

export async function worktreeCandidates(kit) {
  const { repository: repo, git, chains } = kit;
  const heads = chains.summary(repo.identity).map((summary) => summary.head);
  const defaultRef = defaultRefOf(git, repo.root);
  const candidates = [];
  const kept = [];
  for (const item of listWorktrees(git, repo.root)) {
    if (real(item.path) === real(repo.mainRoot) || item.bare) continue;
    const head = leaseForPath(heads, { path: item.path, commonDir: repo.commonDir });
    if (!isCalmerLock(item.lockReason) && !releasedHere(kit, item, head)) kept.push({ path: item.path, reason: "it does not carry the calmer lock reason" });
    else if (head === null || item.branch === null) kept.push({ path: item.path, reason: "it has no lease or no branch" });
    else {
      const found = await describe(kit, item, head, defaultRef);
      if (found.row) candidates.push(found.row);
      else kept.push({ path: item.path, reason: found.kept });
    }
  }
  return { candidates, kept };
}

export function stateCandidates(kit, { observe = false } = {}) {
  const { repository: repo, git, chains } = kit;
  const registered = listWorktrees(git, repo.root).map((item) => real(item.path));
  const rows = [];
  for (const { key, dir, head, records } of chains.summary(repo.identity)) {
    if (head === null || head.state !== "released") continue;
    const branchGone = head.branch === null || !git.ok(repo.root, ["show-ref", "--verify", "--quiet", `refs/heads/${head.branch}`]);
    if (!branchGone || existsSync(head.path) || registered.includes(real(head.path))) continue;
    const keptEpoch = head.branch !== null && listPins(git, repo.root, head.branch).length > 0 ? head.epoch : null;
    const epochs = records.map((record) => record.epoch).filter((epoch) => epoch !== keptEpoch);
    if (epochs.length === 0) continue;
    const goneAt = observe ? chains.markGone(dir, head.epoch, kit.now()) : chains.goneAt(dir, head.epoch);
    if (goneAt === null || kit.now() - Math.max(Date.parse(head.created_at), goneAt) < STATE_AGE_MS) continue;
    rows.push({ key, dir, epochs, keptEpoch });
  }
  return rows;
}

const table = (rows) => rows.map((row) => `  ${row.repo} ${row.branch} ${row.path} ${row.evidence} ${row.size} bytes dirty ${row.dirty} unpushed ${row.unpushed} lease ${row.lease}${row.ignored.length ? ` ignored ${row.ignored.map((item) => `${item.path} ${item.size} bytes`).join(", ")}` : ""}`);

export async function previewCleanup(kit, { only = null }) {
  const withWorktrees = only === null || only === "worktrees";
  const withState = only === null || only === "state";
  const found = withWorktrees ? await worktreeCandidates(kit) : { candidates: [], kept: [] };
  const chains = withState ? stateCandidates(kit, { observe: true }) : [];
  const stores = withState ? (await damagedStores(kit.home)).map(({ host, login, path, state }) => ({ host, login, path, state })) : [];
  const touches = [...found.candidates.map((row) => ({ type: "path", ref: row.path })), ...chains.map((row) => ({ type: "path", ref: row.dir })), ...stores.map((row) => ({ type: "path", ref: row.path }))];
  const reclaimable = found.candidates.reduce((total, row) => total + row.size, 0);
  const masker = kit.masker ?? currentMasker();
  const preview = await buildPreview({
    kind: "cleanup", touches, repo: kit.repository.id, session: kit.clientSession, home: kit.home, now: kit.now(), mask: (text) => masker.mask(text),
    extra: { branches: found.candidates.map((row) => row.branch), candidates: found.candidates, kept: found.kept, chains, stores, only, reclaimable },
  });
  await writePreview({ atomic: kit.atomic, home: kit.home, preview });
  const out = ["cleanup preview:", ...table(found.candidates), ...chains.map((row) => `  lease chain ${row.key} gone for 30 days: ${row.epochs.length} records`), ...stores.map((row) => `  rate-limit file ${row.path} is ${row.state}: apply renames it aside`), ...found.kept.map((row) => `  kept ${row.path}: ${row.reason}`)];
  out.push(`reclaimable: ${reclaimable} bytes`, `preview-id: ${preview.id}`, `to apply: ask the user, then run calmer cleanup --apply ${preview.id}; the client asks a second time`, askSentence(preview));
  return { exit: EXIT.ok, lines: out, data: { previewId: preview.id, candidates: found.candidates, chains, stores } };
}

async function restore(kit, dir, pruning, head, reason) {
  const registered = listWorktrees(kit.git, kit.repository.root).find((item) => real(item.path) === real(head.path));
  if (registered !== undefined && !registered.locked) kit.git.run(kit.repository.root, ["worktree", "lock", "--reason", lockReasonOf(head.key), "--", head.path]);
  const state = head.state === "released" ? "released" : "held";
  await kit.chains.append(dir, { head: pruning, record: newRecord(stateRecord(kit, pruning, { state, client: head.client, sessionId: head.session_id })) });
  return { status: "failed", reason };
}

export async function pruneOne(kit, row) {
  const { git, chains, repository: repo } = kit;
  const dir = chains.dirOf(repo.identity, row.key);
  const head = chains.read(dir).head;
  if (head === null || head.epoch !== row.leaseEpoch) return { status: "skipped", reason: "its lease changed" };
  const pruning = newRecord(stateRecord(kit, head, { state: "pruning", branch: row.branch, creator: kit.creator() }));
  if (!(await chains.append(dir, { head, record: pruning })).ok) return { status: "skipped", reason: "adopt or work took the lease first" };
  const tip = git.text(repo.root, ["rev-parse", "--verify", "--quiet", `refs/heads/${row.branch}`]);
  if (tip !== row.headSha) return restore(kit, dir, pruning, head, "the branch tip moved");
  const pin = createPin(git, repo.root, { branch: row.branch, sha: tip, now: kit.now() });
  if (!pin.ok) return restore(kit, dir, pruning, head, `no pin: ${pin.reason}`);
  if (chains.read(dir).head?.epoch !== pruning.epoch) return { status: "skipped", reason: "adopt or work took the lease first" };
  git.run(repo.root, ["worktree", "unlock", "--", row.path]);
  const removed = git.run(repo.root, ["worktree", "remove", "--", row.path]);
  if (removed.status !== 0) return restore(kit, dir, pruning, head, `removal failed: ${removed.stderr.trim().split("\n")[0]}`);
  const verified = git.text(repo.root, ["rev-parse", "--verify", "--quiet", pin.ref]) === tip;
  const deleted = verified && git.run(repo.root, ["branch", "-D", "--", row.branch]).status === 0;
  const closed = await chains.append(dir, { head: pruning, record: newRecord(stateRecord(kit, pruning, { state: "released", client: head.client, sessionId: head.session_id })) });
  if (!closed.ok) return { status: "failed", pin: pin.ref, reason: `the lease chain of ${row.key} changed while the worktree was removed, so its released record was not written` };
  return { status: "removed", pin: pin.ref, branchDeleted: deleted };
}

function removeChain(kit, chain, current) {
  if (!current.some((item) => item.dir === chain.dir)) return { status: "skipped", reason: "it changed after the preview" };
  for (const epoch of chain.epochs) kit.atomic.removeKind("lease", `${chain.dir}/${epoch}.json`);
  removeGoneMarkers(kit.atomic, chain.dir);
  return { status: "removed" };
}

function moveAside(kit, store, damaged) {
  if (!damaged.has(store.path)) return { status: "skipped", reason: "it changed after the preview" };
  try {
    moveStoreAside(kit.atomic, store.path, kit.now());
    return { status: "removed" };
  } catch (error) {
    return { status: "failed", reason: error.message };
  }
}

export async function applyCleanup(kit, { id }) {
  const preview = readStoredPreview({ atomic: kit.atomic, home: kit.home, id });
  if (preview === null) return fail(EXIT.error, `there is no preview ${id}: run calmer cleanup first`);
  const verdict = verifyApply({ preview, id, kind: "cleanup", now: kit.now(), repo: kit.repository.id, session: kit.clientSession, home: kit.home });
  if (!verdict.ok) return fail(EXIT.error, verdict.message);
  const fresh = (await worktreeCandidates(kit)).candidates;
  const wanted = new Set(preview.candidates.map((row) => row.path));
  const added = preview.only === "state" ? [] : fresh.filter((row) => !wanted.has(row.path));
  if (added.length > 0) return fail(EXIT.error, `the candidates changed since the preview (${added.map((row) => row.branch).join(", ")} is new): run calmer cleanup again`);
  const results = [];
  for (const row of preview.candidates) {
    const now = fresh.find((item) => item.path === row.path);
    const changed = now === undefined || now.headSha !== row.headSha || now.leaseEpoch !== row.leaseEpoch || now.dirty !== row.dirty || ignoredKey(now) !== ignoredKey(row);
    results.push({ row, ...(changed ? { status: "skipped", reason: "it changed after the preview" } : await pruneOne(kit, row)) });
  }
  const currentChains = preview.chains.length === 0 ? [] : stateCandidates(kit);
  for (const chain of preview.chains) results.push({ row: chain, ...removeChain(kit, chain, currentChains) });
  const damaged = new Set(preview.stores.length === 0 ? [] : (await damagedStores(kit.home)).map((store) => store.path));
  for (const store of preview.stores) results.push({ row: store, ...moveAside(kit, store, damaged) });
  const bad = results.filter((item) => item.status !== "removed");
  const out = results.map((item) => `${item.status} ${item.row.path ?? item.row.key}${item.reason ? `: ${item.reason}` : ""}${item.pin ? ` (pin ${item.pin})` : ""}`);
  if (bad.length > 0) out.push(`${bad.length} not removed: fix the reason and run calmer cleanup again`);
  return { exit: bad.length > 0 ? EXIT.error : EXIT.ok, lines: out, data: { results: results.map((item) => ({ status: item.status, reason: item.reason ?? null })) } };
}

export { STALE_EXIT };
