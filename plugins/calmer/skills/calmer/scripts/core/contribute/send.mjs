import { fill } from "../drift/copy.mjs";
import { EXIT } from "../output.mjs";
import { lintContribution, renderIssue, renderPull } from "./body.mjs";
import { readCheckRecord, recordBlock, recordLines } from "./check-record.mjs";
import { FIX_LIMITS, decideOutcome } from "./decision.mjs";
import { strayCounts } from "./numbers.mjs";
import { runPreflight } from "./preflight.mjs";
import { diffSize, runProof } from "./proof.mjs";
import { UPSTREAM_ID, UPSTREAM_SLUG, listRecords, readRecord, writeProof, writeRecord } from "./record.mjs";
import { bundleOf, checksArgument, fetchBase, gitFacts, previewKit } from "./send-facts.mjs";
import { REQUIRED_KEYS, missingKeys } from "./text.mjs";

const fail = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });
const stop = (lines, data) => ({ exit: EXIT.notReady, lines, data });
const ACTIVE_STATES = Object.freeze(["started", "previewed"]);
const VERDICT_TEXT = Object.freeze({
  "no-change": "the worktree holds no change against the project's current tip",
  "no-test": "the change has no new or changed test file, so there is no test that fails now and passes after",
  "base-passes": "the test passes on the base, so it does not show the problem",
  "head-fails": "the test still fails with the fix",
  "base-broken": "the tests gave no result on the clean copy of the base",
  "head-broken": "the tests gave no result on the clean copy of the fix",
});
const REASON_TEXT = Object.freeze({
  kind: "this is not a defect or a drift update",
  test: "there is no test that fails now and passes after",
  size: `the change is too big: more than ${FIX_LIMITS.lines} changed lines or ${FIX_LIMITS.files} files`,
  policy: "the project takes no pull requests from outsiders",
});
const ISSUE_HINT = "it can still be an issue: write the issue text file and run calmer contribute send --issue-only --text-file <file>";

export function pickRecord({ home, key }) {
  if (key !== null) {
    const found = readRecord({ home, id: key });
    return found === null ? { problem: `there is no contribution ${key}: run calmer contribute start first` } : { record: found };
  }
  const active = listRecords({ home }).filter((record) => ACTIVE_STATES.includes(record.state));
  if (active.length === 1) return { record: active[0] };
  if (active.length === 0) return { problem: "there is no started contribution: run calmer contribute start first" };
  return { problem: `there is more than one started contribution (${active.map((record) => record.id).join(", ")}): name one` };
}

const forkLine = ({ repo, reason }) => `calmer: your GitHub account already has ${repo}, and ${reason === "parent" ? "it is a fork of another project" : "it is not a fork"}. Calmer will not touch it: rename or delete it, then run this again.`;
const testKindOf = (proof) => (proof.verdict === "docs-only" ? "docs" : proof.ok ? "fixture" : "none");
const strayLine = (numbers) => `calmer: the text file states a count of tests or checks (${numbers.join(", ")}) that the record does not hold: leave the count out, because Calmer prints the results from the record`;

async function lintTexts({ deps, rendered, changelog }) {
  const linted = await lintContribution({ text: rendered.body, changelog, assertSendable: deps.assertSendable });
  if (!linted.ok) return linted.problems.map((problem) => `calmer: the text was refused: ${problem}`);
  await deps.assertSendable(rendered.title, { repo: UPSTREAM_SLUG });
  return [];
}

async function storePreview({ deps, pre, facts, worktree }) {
  const checks = checksArgument({ deps, viewer: pre.viewer, worktree });
  const made = await deps.checks.contributePreview({ kit: previewKit(deps), repo: UPSTREAM_ID, facts, checks });
  return made.ok ? { ok: true, preview: made.preview, lines: made.lines } : { ok: false, lines: made.lines };
}

const nextLine = (id) => `next: only after a yes to every question above, run: calmer contribute send --apply ${id}`;

function questionLines({ deps, pre, facts }) {
  const { texts } = deps.copy;
  const own = facts.mode === "pull" && pre.viewer.fork.state === "missing" ? [`ask the user: ${fill(texts["CT-OWN-COPY"], { login: pre.viewer.login })}`] : [];
  return [...own, `ask the user: ${fill(texts["CT-SEND"], { title: facts.title, body: facts.body, n: facts.paths.length })}`];
}

const sent = ({ deps, pre, made, facts }) => ({ exit: EXIT.ok, lines: [...pre.lines, ...made.lines, ...questionLines({ deps, pre, facts }), nextLine(made.preview.id)], data: { stage: "preview", mode: facts.mode, previewId: made.preview.id } });

async function previewIssue({ deps, pre, key, text }) {
  if (pre.policy.issues !== "open") return stop([...pre.lines, "calmer: issues are closed to outsiders, so there is nothing to send"], { stage: "issues-closed" });
  const missing = missingKeys(text, "issue");
  if (missing.length > 0) return fail(`calmer: the text file needs ${missing.join(", ")}`);
  const bundle = bundleOf({ deps, key, text });
  const rendered = renderIssue({ templates: deps.templates, text, bundle });
  const problems = await lintTexts({ deps, rendered, changelog: bundle.drift?.changelog ?? null });
  if (problems.length > 0) return fail(...problems);
  const facts = { mode: "issue", title: rendered.title, body: rendered.body, branch: null, baseTip: null, headSha: null, forkLogin: pre.viewer.login, forkExists: null, draft: null, commits: [], diffStat: "", diff: "", paths: [], redaction: { masked: 0 } };
  const made = await storePreview({ deps, pre, facts, worktree: null });
  return made.ok ? sent({ deps, pre, made, facts }) : fail(...made.lines);
}

const issueOnlyStop = ({ pre, texts, reasons, verdict }) => stop([...pre.lines, ...texts.map((text) => `calmer: this cannot be sent as a fix: ${text}`), ISSUE_HINT], { stage: "issue-only", reasons, verdict });

function refusedFix({ pre, proof, decision }) {
  const texts = [...(proof.ok ? [] : [VERDICT_TEXT[proof.verdict]]), ...decision.reasons.filter((reason) => reason !== "test" || proof.ok).map((reason) => REASON_TEXT[reason])];
  return issueOnlyStop({ pre, texts, reasons: decision.reasons, verdict: proof.verdict });
}

export const pullsClosedStop = (pre) => issueOnlyStop({ pre, texts: [REASON_TEXT.policy], reasons: ["policy"], verdict: null });

async function previewPull({ deps, pre, key, text }) {
  const { viewer, policy } = pre;
  if (viewer.fork.state === "refused") return fail(forkLine(viewer.fork));
  const missing = missingKeys(text, "pull");
  if (missing.length > 0) return fail(`calmer: the text file needs ${missing.join(", ")}`);
  const picked = pickRecord({ home: deps.home, key });
  if (picked.problem !== undefined) return fail(`calmer: ${picked.problem}`);
  const { record } = picked;
  const head = deps.git.text(record.worktree, ["rev-parse", "HEAD"]);
  if (head === null) return fail(`calmer: git cannot read the worktree ${record.worktree}`);
  if (!fetchBase({ git: deps.git, clone: record.clone, base: policy.baseTip })) return fail("calmer: the clone does not have the current tip of the project, so nothing can be compared");
  const base = policy.baseTip;
  const proof = runProof({ git: deps.git, cwd: record.worktree, base, head, home: deps.home, nodeTest: deps.nodeTest, removeTree: deps.removeTree });
  await writeProof({ atomic: deps.atomic, home: deps.home, id: record.id, proof });
  const decision = decideOutcome({ kind: record.kind ?? "defect", test: testKindOf(proof), diff: diffSize({ git: deps.git, cwd: record.worktree, base, head }), pullsOpen: policy.pullRequests === "open" });
  if (!proof.ok || decision.mode !== "fix") return refusedFix({ pre, proof, decision });
  const bundle = bundleOf({ deps, key: record.id, text });
  const checked = readCheckRecord({ git: deps.git, cwd: record.worktree, head, home: deps.home });
  const block = recordBlock(checked);
  const stray = strayCounts({ text, keys: REQUIRED_KEYS.pull, allowed: [proof.red?.line, proof.green?.line, ...recordLines(checked)] });
  if (stray.length > 0) return fail(strayLine(stray));
  const rendered = renderPull({ templates: deps.templates, text, bundle, proof, record: { ...checked, block } });
  const problems = await lintTexts({ deps, rendered, changelog: bundle.drift?.changelog ?? null });
  if (problems.length > 0) return fail(...problems);
  const facts = { mode: "pull", title: rendered.title, body: rendered.body, branch: record.branch, baseTip: base, headSha: head, forkLogin: viewer.login, forkExists: viewer.fork.state === "ready", draft: rendered.draft, ...gitFacts({ git: deps.git, cwd: record.worktree, base, head }), redaction: { masked: 0 } };
  const made = await storePreview({ deps, pre, facts, worktree: record.worktree });
  if (!made.ok) return fail(...made.lines);
  await writeRecord({ atomic: deps.atomic, home: deps.home, record: { ...record, state: "previewed", mode: "pull", updated_at: new Date(deps.now()).toISOString() } });
  return sent({ deps, pre, made, facts });
}

export async function previewSend({ deps, key, issueOnly, text }) {
  const pre = await runPreflight({ upstream: deps.upstream, installed: deps.installed });
  if (pre.stop !== null) return stop(pre.lines, { stage: "stopped", stop: pre.stop });
  return issueOnly ? previewIssue({ deps, pre, key, text }) : previewPull({ deps, pre, key, text });
}
