import { NEEDS_YOU } from "../config/cmd-guard.mjs";
import { EXIT } from "../output.mjs";
import { recordFork } from "./fork-record.mjs";
import { runPreflight } from "./preflight.mjs";
import { RECORD_VERSION, UPSTREAM_ID, listRecords, readRecord, writeRecord } from "./record.mjs";
import { pullsClosedStop } from "./send.mjs";
import { checksArgument, fetchBase, gitFacts, previewKit } from "./send-facts.mjs";

export const CONFIRM = "Send this? Type y to send it, or anything else to send nothing:";
const fail = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });
const stamp = (deps) => new Date(deps.now()).toISOString();

const issueFacts = (preview, viewer) => ({ mode: "issue", title: preview.title, body: preview.body, branch: null, baseTip: null, headSha: null, forkLogin: viewer.login, forkExists: null, draft: null, commits: [], diffStat: "", diff: "", paths: [], redaction: preview.redaction });

function pullFacts({ deps, pre, preview, record }) {
  const head = deps.git.text(record.worktree, ["rev-parse", "HEAD"]);
  const base = pre.policy.baseTip;
  if (head === null || !fetchBase({ git: deps.git, clone: record.clone, base })) return null;
  const forkExists = pre.viewer.fork.state === "ready";
  return { mode: "pull", title: preview.title, body: preview.body, branch: preview.branch, baseTip: base, headSha: head, forkLogin: pre.viewer.login, forkExists, draft: preview.draft, ...gitFacts({ git: deps.git, cwd: record.worktree, base, head }), redaction: preview.redaction };
}

const nextLine = (id) => `next: show the new preview to the user exactly as printed, and only after a yes run: calmer contribute send --apply ${id}`;

async function renewed({ deps, pre, facts, moved, worktree }) {
  const checks = checksArgument({ deps, viewer: pre.viewer, worktree });
  const made = await deps.checks.contributePreview({ kit: previewKit(deps), repo: UPSTREAM_ID, facts, checks });
  if (!made.ok) return fail(...made.lines);
  const head = `calmer: the project changed since the preview (${moved.join("; ")}), so nothing was sent. This is the new preview:`;
  return { exit: EXIT.error, lines: [head, ...made.lines, nextLine(made.preview.id)], errors: [{ message: "the project changed since the preview" }], data: { stage: "renewed", previewId: made.preview.id } };
}

async function confirmed(deps, preview) {
  const shown = deps.checks.sendPreviewLines(preview).join("\n");
  return /^y(es)?$/i.test(String((await deps.prompt(`${shown}\n${CONFIRM}`)) ?? "").trim());
}

function recorder(deps, start) {
  let current = start;
  const save = async (fields) => {
    current = { ...current, ...fields, updated_at: stamp(deps) };
    await writeRecord({ atomic: deps.atomic, home: deps.home, record: current });
    return current;
  };
  return { save, now: () => current };
}

const handoffLines = (posted, preview) => [
  `calmer: GitHub did not let this token open the pull request, so open it yourself: ${posted.url}`,
  ...(posted.bodyInUrl ? ["the text is already in that address"] : ["the text did not fit the address: paste this text as the body:", ...preview.body.split("\n")]),
];

async function openPull({ deps, pre, preview, record }) {
  const { save } = recorder(deps, record);
  if (pre.viewer.fork.state === "missing") {
    await save({ fork: pre.viewer.fork.repo });
    await deps.upstream.fork();
  }
  const pushed = await deps.upstream.push({ dir: record.worktree, branch: preview.branch, sha: preview.headSha });
  await recordFork({ deps, fork: pushed.repo });
  await save({ state: "pushed", fork: pre.viewer.fork.repo });
  const onPosted = ({ number, url }) => save({ state: "opened", pull: number, url });
  const posted = await deps.upstream.createPull({ title: preview.title, body: preview.body, base: pre.policy.defaultBranch, branch: preview.branch, draft: preview.draft, onPosted });
  if (posted.kind === "handoff") {
    await save({ state: "handoff", pull: null, url: posted.url });
    return { exit: EXIT.ok, lines: handoffLines(posted, preview), data: { stage: "handoff", url: posted.url } };
  }
  await save({ state: posted.state === "open" ? "opened" : posted.state, pull: posted.number, url: posted.url });
  if (posted.state !== "open") return { exit: EXIT.ok, lines: [`the pull request ${posted.url} is ${posted.state}: it was not reopened and nothing more was sent`], data: { stage: posted.state, pull: posted.number, url: posted.url } };
  const follow = `to follow it, run in ${record.worktree}: calmer pr watch ${posted.number} --bounded`;
  return { exit: EXIT.ok, lines: [`opened: ${posted.url}`, follow], data: { stage: "opened", pull: posted.number, url: posted.url } };
}

async function openIssue({ deps, pre, preview, id }) {
  const recordId = `issue-${id}`;
  const found = readRecord({ home: deps.home, id: recordId });
  if (found !== null && found.issue !== null) return { exit: EXIT.ok, lines: [`already opened: ${found.url}`], data: { stage: "opened", issue: found.issue, url: found.url } };
  const stampNow = stamp(deps);
  const start = found ?? { v: RECORD_VERSION, id: recordId, key: recordId, login: pre.viewer.login, branch: null, worktree: null, clone: null, fork: null, state: "sending", mode: "issue", pull: null, issue: null, previewId: id, since: stampNow, created_at: stampNow, updated_at: stampNow };
  const { save } = recorder(deps, start);
  await save({});
  const onPosted = ({ number, url }) => save({ state: "opened", issue: number, url });
  const posted = await deps.upstream.createIssue({ title: preview.title, body: preview.body, since: start.since, onPosted });
  await save({ state: "opened", issue: posted.number, url: posted.url });
  return { exit: EXIT.ok, lines: [`opened: ${posted.url}`], data: { stage: "opened", issue: posted.number, url: posted.url } };
}

const recordOf = (deps, preview) => (preview.mode === "issue" ? null : listRecords({ home: deps.home }).find((record) => record.branch === preview.branch) ?? null);

export async function applySend({ deps, id }) {
  if (deps.isTerminal && ((deps.exec.clientAncestor?.() ?? null) !== null || (deps.client ?? null) !== null)) return fail(NEEDS_YOU);
  const read = deps.checks.readSendPreview({ kit: previewKit(deps), repo: UPSTREAM_ID, id });
  if (!read.ok) return fail(read.message);
  const { preview } = read;
  const pre = await runPreflight({ upstream: deps.upstream, installed: deps.installed });
  if (pre.stop !== null) return { exit: EXIT.notReady, lines: pre.lines, data: { stage: "stopped", stop: pre.stop } };
  if (preview.mode !== "issue" && pre.mode === "issue") return pullsClosedStop(pre);
  const record = recordOf(deps, preview);
  if (preview.mode !== "issue" && record === null) return fail(`calmer: no contribution of this machine holds the branch ${preview.branch}, so run calmer contribute send again`);
  const facts = preview.mode === "issue" ? issueFacts(preview, pre.viewer) : pullFacts({ deps, pre, preview, record });
  if (facts === null) return fail("calmer: the clone does not have the current tip of the project, so nothing can be compared");
  const moved = deps.checks.previewDrift({ preview, facts, forkCreated: (record?.fork ?? null) !== null });
  if (moved.length > 0) return renewed({ deps, pre, facts, moved, worktree: record?.worktree ?? null });
  const checked = await deps.checks.checkContribution({ checks: checksArgument({ deps, viewer: pre.viewer, worktree: record?.worktree ?? null }), facts });
  if (!checked.ok) return fail(...checked.lines);
  if (deps.isTerminal && !(await confirmed(deps, preview))) return { exit: EXIT.ok, lines: ["Nothing was sent."], data: { sent: 0 } };
  return preview.mode === "issue" ? openIssue({ deps, pre, preview, id }) : openPull({ deps, pre, preview, record });
}
