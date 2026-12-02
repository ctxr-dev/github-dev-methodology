import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gatePreview } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { previewLines } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-facts.mjs";
import { PREVIEW_TTL_MS, buildPreview, checkPreview, previewDigest, readStoredPreview, verifyApply, writePreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { checkContribution, contributePreview, previewDrift, readSendPreview, sendPreviewLines } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/preview.mjs";
import { MASKED, SEED, seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { NOREPLY, OFFSET_DATE, contribution, git, put } from "./lib/checks-world.mjs";
import { MASKER } from "./lib/scan-masker.mjs";

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const REPO = "github.com/ctxr-dev/calmer";
const DIFF = "diff --git a/a.txt b/a.txt\n+++ b/a.txt\n@@ -0,0 +1 @@\n+a thing\n";
const SUBJECT = "fix(drift): handle an empty row";
const MESSAGE = `${SUBJECT}\n\nAssisted-by: claude:opus`;
const SESSION = "sess-1";

function setUp(t, { message = MESSAGE, options = {} } = {}) {
  const c = contribution(t, options);
  const sha = c.commit({ message });
  const masker = seededMasker();
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker });
  const kit = { home: c.home, atomic, masker, now: () => T0, holder: { holder: SESSION } };
  const facts = {
    mode: "pull", title: SUBJECT, body: "What was wrong.\n\nAn AI helped.", branch: "fix/fix-1", baseTip: c.base, headSha: sha, forkLogin: "patricia-pat", forkExists: true, draft: false,
    commits: [{ sha, subject: SUBJECT, message }], diffStat: "1 file changed, 1 insertion(+)", diff: DIFF, paths: ["a.txt"], redaction: { masked: 0 },
  };
  return { c, kit, facts, masker, atomic, checks: { ...c.ports, worktree: c.worktree, noreply: NOREPLY, masker: MASKER } };
}

const send = (s, overrides = {}) => contributePreview({ kit: s.kit, repo: REPO, facts: { ...s.facts, ...overrides }, checks: s.checks });
const stored = (s) => (existsSync(join(s.c.home, "previews")) ? readdirSync(join(s.c.home, "previews")) : []);
const gate = (s, id, home = s.c.home) => gatePreview({ id, readPreview: (name) => readStoredPreview({ atomic: s.atomic, home, id: name }), mask: (x) => x, now: T0 + 1000, repo: REPO, session: SESSION, home });

test("a pull preview is the contribute-send kind with the frozen shape, a 16-digit id and the home bound", async (t) => {
  const s = setUp(t);
  const { ok, preview } = await send(s);
  assert.equal(ok, true);
  assert.equal(preview.kind, "contribute-send");
  assert.deepEqual(checkPreview(preview), []);
  assert.equal(preview.id, preview.digest.slice(0, 16));
  assert.equal(preview.bound.home, s.c.home);
  assert.equal(Date.parse(preview.expires_at) - Date.parse(preview.created_at), PREVIEW_TTL_MS);
  assert.deepEqual(preview.writes, ["push fix/fix-1", "open a pull request"]);
  assert.deepEqual(preview.touches, [{ type: "remote", ref: "push fix/fix-1" }, { type: "remote", ref: "open a pull request" }]);
  assert.deepEqual(preview.commits, [`${preview.shas[0].slice(0, 7)} ${SUBJECT}`]);
  assert.deepEqual(readStoredPreview({ atomic: s.atomic, home: s.c.home, id: preview.id }), preview);
});

test("two previews with the same content have the same id and an edit to any input changes it and is refused at apply", async (t) => {
  const s = setUp(t);
  const { preview } = await send(s);
  assert.equal((await send(s)).preview.id, preview.id);
  const edits = {
    title: "another title", body: "another body", branch: "fix/fix-2", baseTip: "c".repeat(40), headSha: "d".repeat(40), forkLogin: "other-login", forkExists: false, draft: true,
    diff: `${DIFF}+more\n`, shas: [...preview.shas, "e".repeat(40)], commits: [...preview.commits, "eeeeeee more"], messages: ["another message"], paths: ["b.txt"], writes: ["open an issue"],
  };
  for (const [field, value] of Object.entries(edits)) {
    const edited = { ...preview, [field]: value };
    assert.notEqual(previewDigest(edited), preview.digest, field);
    assert.equal(verifyApply({ preview: edited, id: preview.id, now: T0, repo: REPO, session: SESSION, home: s.c.home }).reason, "digest", field);
  }
  const another = (await send(s, { title: "another title" })).preview;
  assert.notEqual(another.id, preview.id);
  assert.notEqual((await send(s, { diff: `${DIFF}+more\n` })).preview.id, preview.id);
});

test("the home that wrote the preview is an input: another home gives another id and a copy is refused", async (t) => {
  const s = setUp(t);
  const first = (await send(s)).preview;
  const other = setUp(t);
  assert.deepEqual(other.facts, s.facts);
  const second = (await send(other)).preview;
  assert.notEqual(second.id, first.id);
  assert.equal(second.bound.home, other.c.home);
  put(join(other.c.home, "previews", `${first.id}.json`), JSON.stringify(first));
  const copied = readSendPreview({ kit: other.kit, repo: REPO, id: first.id });
  assert.equal(copied.ok, false);
  assert.match(copied.message, /^calmer: the preview is refused \(home\)/);
  const edited = { ...first, bound: { ...first.bound, home: other.c.home } };
  assert.notEqual(previewDigest(edited), first.digest);
  assert.equal(verifyApply({ preview: edited, id: first.id, now: T0, repo: REPO, session: SESSION, home: other.c.home }).reason, "digest");
  assert.equal((await gate(other, first.id)).cause, "home");
  assert.equal((await gate(other, second.id)).decision, "ask");
  assert.equal((await gate(s, second.id)).cause, "missing");
});

test("the hook gate asks about a stored contribution and names the apply command", async (t) => {
  const s = setUp(t);
  const { preview } = await send(s);
  const result = await gate(s, preview.id);
  assert.equal(result.decision, "ask");
  assert.equal(result.command, `calmer contribute send --apply ${preview.id}`);
  assert.ok(result.reason.startsWith(`Title: ${SUBJECT}\n`));
});

test("the printed preview has the marker lines of pr round, the whole text, every message and the escaped diff", async (t) => {
  const s = setUp(t);
  const { preview, lines } = await send(s, { diff: `${DIFF}+\u001b[31mred\u0085\n+tab\there\n`, paths: ["a.txt", "docs/b.md"] });
  const frame = previewLines({ id: preview.id, digest: preview.digest, expires_at: preview.expires_at, threads: [], steps: [], replies: [] });
  assert.deepEqual([lines[0], lines.at(-1)], [frame[0], frame.at(-1)]);
  assert.match(lines[0], new RegExp(`^\\*\\*Preview ${preview.id}, fingerprint [0-9a-f]{8}, valid until \\d\\d:\\d\\d \\(30 minutes\\)\\*\\*$`));
  assert.match(lines.at(-1), new RegExp(`^\\*\\*End of preview ${preview.id}\\.\\*\\* Fingerprint [0-9a-f]{8}, valid until \\d\\d:\\d\\d\\. Nothing has been sent\\.$`));
  const text = lines.join("\n");
  for (const expected of [`**Title:** ${SUBJECT}`, "What was wrong.", "An AI helped.", "**Branch:** fix/fix-1", "- push fix/fix-1", "- open a pull request", "- docs/b.md", "Assisted-by: claude:opus", "+\\u001b[31mred\\u0085", "+tab\there", "No private name of this machine"]) assert.ok(text.includes(expected), expected);
  assert.equal(text.includes("\u001b"), false);
  assert.deepEqual(sendPreviewLines(preview), lines);
});

test("the commit messages heading counts commits, not the lines of their messages", async (t) => {
  const s = setUp(t);
  const message = "fix: handle the case\n\nThe first line of the body.\nThe second line of the body.";
  const { lines } = await send(s, { commits: [{ ...s.facts.commits[0], message }] });
  assert.ok(lines.includes("**Commits (1)**"));
  assert.ok(lines.includes("**Commit messages (1)**"), lines.filter((line) => line.startsWith("**Commit")).join("|"));
});

test("a private string stops the preview with the kind and the place and stores nothing", async (t) => {
  const s = setUp(t);
  put(join(s.c.home, "repos", "github.com", "acme-corp", "payroll-service", "marker"), "");
  const stopped = await send(s, { diff: `${DIFF}+path = "${s.c.acct}/work/x"\n` });
  assert.deepEqual([stopped.ok, stopped.lines], [false, ["The diff holds the path of your home folder. Take it out, then try again."]]);
  assert.equal(JSON.stringify(stopped).includes(s.c.acct), false);
  assert.match((await send(s, { body: "see payroll-service" })).lines[0], /^The text holds the name of one of your repositories/);
  assert.match((await send(s, { title: "fix payroll-service" })).lines[0], /^The text holds/);
  assert.match((await send(s, { branch: "fix/payroll-service" })).lines[0], /^The branch name holds the name of one of your repositories/);
  assert.match((await send(s, { commits: [{ ...s.facts.commits[0], message: `fix: in ${s.c.acct}` }] })).lines[0], /^A commit message holds the path of your home folder/);
  assert.deepEqual(stored(s), []);
});

test("the noreply address and the fork login that the contribution publishes are not private strings", async (t) => {
  const s = setUp(t, { options: { user: "patricia" } });
  assert.equal((await send(s, { body: `Co-authored-by: Pat <${NOREPLY}>\n\nFork of patricia-pat.` })).ok, true);
});

test("a commit that fails the identity, date or trailer check stops the preview with the amend line and stores nothing", async (t) => {
  const identity = setUp(t);
  identity.c.commit({ file: "b.txt", env: { GIT_AUTHOR_EMAIL: "real.person@acme.test" } });
  const stopped = await send(identity, { headSha: git(identity.c.worktree, ["rev-parse", "HEAD"]) });
  assert.equal(stopped.ok, false);
  assert.ok(stopped.lines.includes(`Fix it with: git -C ${identity.c.worktree} commit --amend --reset-author`));
  const date = setUp(t);
  date.c.commit({ file: "b.txt", env: { GIT_AUTHOR_DATE: OFFSET_DATE, GIT_COMMITTER_DATE: OFFSET_DATE } });
  const dated = await send(date, { headSha: git(date.c.worktree, ["rev-parse", "HEAD"]) });
  assert.ok(dated.lines.includes(`Fix it with: TZ=UTC git -C ${date.c.worktree} commit --amend --reset-author --no-edit`));
  const trailer = setUp(t, { message: "fix: x\n\nSigned-off-by: Agent <agent@example.com>" });
  assert.equal((await send(trailer)).ok, false);
  for (const s of [identity, date, trailer]) assert.deepEqual(stored(s), []);
});

test("hidden characters in the title, body, branch, a message or a path are refused and a diff may hold them", async (t) => {
  const s = setUp(t);
  for (const [field, place] of [["title", "The title"], ["body", "The text"], ["branch", "The branch name"], ["paths", "A changed path"]]) {
    const refused = await send(s, { [field]: field === "paths" ? ["a\u200b.txt"] : "x\u202ey" });
    assert.equal(refused.ok, false, field);
    assert.match(refused.lines[0], new RegExp(`^${place} holds hidden characters`), field);
  }
  const message = await send(s, { commits: [{ ...s.facts.commits[0], message: "fix: a\u200bb" }] });
  assert.match(message.lines[0], /^A commit message holds hidden characters/);
  assert.equal((await send(s, { diff: `${DIFF}+\u001b[0m\u0085\n`, body: "line one\n\twith a tab\r\nline three" })).ok, true);
});

test("an issue preview has no branch, commits or diff and one write", async (t) => {
  const s = setUp(t);
  const issue = await contributePreview({ kit: s.kit, repo: REPO, facts: { mode: "issue", title: "Drift row fails", body: "It fails.\n\nAn AI helped.", redaction: { masked: 2 } }, checks: s.checks });
  assert.equal(issue.ok, true);
  assert.deepEqual(issue.preview.writes, ["open an issue"]);
  assert.deepEqual([issue.preview.commits, issue.preview.shas, issue.preview.diff, issue.preview.branch], [[], [], "", null]);
  assert.deepEqual(checkPreview(issue.preview), []);
  assert.equal(issue.lines.join("\n").includes("**Diff**"), false);
  assert.ok(issue.lines.includes("- 2 values masked."));
});

test("a draft or a missing fork changes the writes", async (t) => {
  const s = setUp(t);
  assert.deepEqual((await send(s, { draft: true, forkExists: false })).preview.writes, ["create your fork", "push fix/fix-1", "open a draft pull request"]);
});

test("free text is masked before the digest so the stored preview still verifies", async (t) => {
  const s = setUp(t);
  const { preview } = await send(s, { body: `the token ${SEED} leaked` });
  assert.equal(preview.body, `the token ${MASKED} leaked`);
  assert.deepEqual(readSendPreview({ kit: s.kit, repo: REPO, id: preview.id }), { ok: true, preview });
});

test("readSendPreview refuses a missing, malformed, expired, foreign or other-kind preview", async (t) => {
  const s = setUp(t);
  const { preview } = await send(s);
  const read = (overrides = {}) => readSendPreview({ kit: s.kit, repo: REPO, id: preview.id, ...overrides });
  assert.equal(read().ok, true);
  assert.match(read({ id: "0".repeat(16) }).message, /there is no preview/);
  assert.match(read({ id: "../x" }).message, /is not a preview id/);
  assert.match(read({ kit: { ...s.kit, now: () => T0 + 31 * 60000 } }).message, /refused \(expired\)/);
  assert.match(read({ repo: "github.com/o/other" }).message, /refused \(repo\)/);
  assert.match(read({ kit: { ...s.kit, holder: { holder: "sess-2" } } }).message, /refused \(session\)/);
  const round = await buildPreview({ kind: "pr-round", touches: [{ type: "remote", ref: "reply" }], extra: { repo: REPO, pull: 7, headSha: "a".repeat(40), threads: [], replies: [], reviewers: [], failedRuns: [], steps: [] }, repo: REPO, session: SESSION, home: s.c.home, now: T0, mask: (x) => x });
  await writePreview({ atomic: s.atomic, home: s.c.home, preview: round });
  assert.match(read({ id: round.id }).message, /is not a contribution/);
});

test("previewDrift names what moved and lets the fork that the apply made through", async (t) => {
  const s = setUp(t);
  const { preview } = await send(s);
  const moved = (patch, extra = {}) => previewDrift({ preview, facts: { ...s.facts, ...patch }, ...extra });
  assert.deepEqual(moved({}), []);
  assert.deepEqual(moved({ baseTip: "c".repeat(40) }), ["the upstream branch has moved"]);
  assert.deepEqual(moved({ headSha: "d".repeat(40), commits: [{ ...s.facts.commits[0], sha: "d".repeat(40) }] }), ["the branch has a new commit", "the commits are not the ones that you saw"]);
  assert.deepEqual(moved({ branch: "fix/other" }), ["the branch has another name"]);
  assert.deepEqual(moved({ forkLogin: "someone-else" }), ["the fork belongs to another login"]);
  assert.deepEqual(moved({ forkExists: false }), ["your fork is gone"]);
  const noFork = (await send(s, { forkExists: false })).preview;
  assert.deepEqual(previewDrift({ preview: noFork, facts: s.facts }), ["your fork exists now"]);
  assert.deepEqual(previewDrift({ preview: noFork, facts: s.facts, forkCreated: true }), []);
  assert.deepEqual(previewDrift({ preview, facts: { ...s.facts, forkExists: false }, forkCreated: true }), ["your fork is gone"]);
});

test("checkContribution reads no switch and is the one call before a preview or a push", async (t) => {
  const s = setUp(t, { options: { env: { CALMER_SECRETS: "off", CALMER_GUARD: "off" } } });
  put(join(s.c.home, "state", "switch.json"), JSON.stringify({ guard: { until: 9e15 }, secrets: { until: 9e15 } }));
  assert.equal((await checkContribution({ checks: s.checks, facts: { ...s.facts, diff: `+${s.c.acct}/x` } })).ok, false);
  assert.deepEqual(await checkContribution({ checks: s.checks, facts: s.facts }), { ok: true, lines: [] });
});
