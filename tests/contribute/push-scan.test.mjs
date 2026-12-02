import assert from "node:assert/strict";
import { test } from "node:test";
import { checkContribution } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/preview.mjs";
import { scanCommits } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/push-scan.mjs";
import { ON_DISK_VERSION } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { switchFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { readSwitches } from "../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";
import { DISCLOSURE, NOREPLY, contribution, git, put } from "./lib/checks-world.mjs";
import { MASKER, TOKEN, spiedMasker, tokenOf } from "./lib/scan-masker.mjs";

const MESSAGE_LINE = /^A commit message holds what looks like a secret \(.+, commit [0-9a-f]{7}, line 1\)\. Take it out, then try again\.$/;
const DIFF_LINE = /^The diff holds what looks like a secret \(.+, in docs\/notes\.txt, commit [0-9a-f]{7}, line 1\)\. Take it out, then try again\.$/;
const SWITCHES_ON = Object.freeze({ CALMER_SECRETS: "off", CALMER_GUARD: "off" });
const HOUR_MS = 3_600_000;
const UNCHECKED_LINE = /^Calmer could not check every commit for secrets, so nothing was sent\./;

const scan = (c, shas, masker = MASKER) => scanCommits({ exec: c.exec, masker, worktree: c.worktree, commits: shas.map((sha) => ({ sha })) });

const checksOf = (c, masker = MASKER) => ({ ...c.ports, worktree: c.worktree, noreply: NOREPLY, masker });

function pullFacts(c, sha, message) {
  return {
    mode: "pull", title: "fix: a thing", body: "What was wrong.\n\nAn AI helped.", branch: "fix/fix-1", baseTip: c.base, headSha: sha, forkLogin: "patricia-pat", forkExists: true, draft: false,
    commits: [{ sha, subject: message.split("\n")[0], message }], diffStat: "1 file changed, 1 insertion(+)", diff: "", paths: ["a.txt"], redaction: { masked: 0 },
  };
}

function switchesOn(home) {
  const until = new Date(Date.now() + HOUR_MS).toISOString();
  put(switchFile(home), JSON.stringify({ v: ON_DISK_VERSION, guard: { until }, secrets: { until } }));
  const state = readSwitches({ home });
  assert.deepEqual([state.guard.active, state.secrets.active], [true, true], "the switch file must be active, or the test proves nothing");
}

test("a token in a commit message is named by its place, its kind and its line, and its value is never printed", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, [c.commit({ message: `fix: a thing ${TOKEN}\n\n${DISCLOSURE}` })]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], MESSAGE_LINE);
  assert.equal(lines[0].includes(TOKEN), false);
});

test("a token on an added line of the diff is named by its file, its commit and its line, and its value is never printed", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, [c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN}\n` })]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], DIFF_LINE);
  assert.equal(lines[0].includes(TOKEN), false);
});

test("a token that a later commit removes is still found, because the history that is pushed holds it", async (t) => {
  const c = contribution(t);
  const first = c.commit({ file: "keys.txt", text: `key = ${TOKEN}\n` });
  const second = c.commit({ file: "keys.txt", text: "key = removed\n" });
  assert.equal(git(c.worktree, ["diff", `${c.base}...${second}`]).includes(TOKEN), false);
  const lines = await scan(c, [first, second]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], new RegExp(`commit ${first.slice(0, 7)},`));
});

test("at most five findings are listed and the rest are counted", async (t) => {
  const c = contribution(t);
  const text = Array.from({ length: 7 }, (_, at) => `key${at} = ${tokenOf(at)}`).join("\n");
  const lines = await scan(c, [c.commit({ file: "keys.txt", text: `${text}\n` })]);
  assert.equal(lines.length, 6);
  assert.equal(lines.at(-1), "And 2 more.");
  assert.equal(lines.some((line) => line.includes("ghp_")), false);
});

test("commits without a secret give no line", async (t) => {
  const c = contribution(t);
  const first = c.commit({ file: "a.txt", text: "one\n" });
  const second = c.commit({ file: "b.txt", text: "two\n" });
  assert.deepEqual(await scan(c, [first, second]), []);
});

test("a range of no commit gives no line and asks the masker nothing", async (t) => {
  const c = contribution(t);
  const masker = spiedMasker();
  assert.deepEqual(await scan(c, [], masker), []);
  assert.deepEqual(masker.calls, []);
});

test("a commit that git cannot find never passes as clean", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, ["0".repeat(40)]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], UNCHECKED_LINE);
});

test("a read that git fails never passes as clean", async (t) => {
  const c = contribution(t);
  const failing = { execStream: async () => ({ status: 1, stopped: false }) };
  const lines = await scanCommits({ exec: failing, masker: MASKER, worktree: c.worktree, commits: [{ sha: "a".repeat(40) }] });
  assert.equal(lines.length, 1);
  assert.match(lines[0], UNCHECKED_LINE);
});

test("a masker that has not loaded its full pattern list stops the scan before any commit is read", async (t) => {
  const c = contribution(t);
  const calls = [];
  const limited = { mask: async (text) => text, scan: async (text) => (calls.push(text), { hits: [], complete: true, mode: "core", warnings: [] }) };
  const lines = await scan(c, [c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN}\n` })], limited);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /secret-pattern list is missing or damaged\. Nothing was sent\./);
  assert.deepEqual(calls, [""]);
});

test("checkContribution refuses a pull whose commit message holds a token, with every switch on", async (t) => {
  const c = contribution(t, { env: SWITCHES_ON });
  switchesOn(c.home);
  const message = `fix: a thing ${TOKEN}\n\n${DISCLOSURE}`;
  const result = await checkContribution({ checks: checksOf(c), facts: pullFacts(c, c.commit({ message }), message) });
  assert.equal(result.ok, false);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], MESSAGE_LINE);
});

test("checkContribution refuses a pull whose diff holds a token on an added line, with every switch on", async (t) => {
  const c = contribution(t, { env: SWITCHES_ON });
  switchesOn(c.home);
  const message = `fix: a thing\n\n${DISCLOSURE}`;
  const sha = c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN}\n`, message });
  const result = await checkContribution({ checks: checksOf(c), facts: pullFacts(c, sha, message) });
  assert.equal(result.ok, false);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], DIFF_LINE);
});

test("checkContribution passes a clean pull", async (t) => {
  const c = contribution(t);
  const message = `fix: a thing\n\n${DISCLOSURE}`;
  assert.deepEqual(await checkContribution({ checks: checksOf(c), facts: pullFacts(c, c.commit({ message }), message) }), { ok: true, lines: [] });
});

test("checkContribution does not scan an issue, which has no commit", async (t) => {
  const c = contribution(t);
  const masker = spiedMasker();
  const issue = { mode: "issue", title: "a title", body: "a body", branch: null, commits: [], diff: "", paths: [], forkLogin: "patricia-pat" };
  assert.deepEqual(await checkContribution({ checks: { ...checksOf(c, masker), worktree: null }, facts: issue }), { ok: true, lines: [] });
  assert.deepEqual(masker.calls, []);
});
