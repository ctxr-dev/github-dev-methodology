import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync as gzip } from "node:zlib";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { DEADLINE_MS, decideOutbound, splitCommand } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { liveEntries, readBlockRecord } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { readCopy } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { DATA_DIR, newEnv, tempDir } from "./controls/helpers.mjs";

const texts = readCopy(DATA_DIR);
const real = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const contextual = { rule: "generic-password", label: "password", tier: 2, start: 0, end: 4, line: 1, length: 12 };
const fake = (hits, mode = "full", complete = true) => ({ status: async () => ({ mode }), scan: async () => ({ hits, complete }) });
const bash = (command) => ({ kind: "bash", command });
const decide = (command, extra = {}) => decideOutbound({ client: "claude", call: bash(command), masker: real, texts, ...extra });

test("splitCommand splits on separators, keeps quotes and marks stdin redirects", () => {
  assert.deepEqual(splitCommand(`gh pr comment 5 --body "a b; c" && echo 'x y' | cat < in.txt`), [["gh", "pr", "comment", "5", "--body", "a b; c"], ["echo", "x y"], ["cat", "<", "in.txt"]]);
});

test("a call in none of the seven classes runs no scan", async () => {
  let scans = 0;
  const masker = { status: async () => ({ mode: "full" }), scan: async () => (scans++, { hits: [], complete: true }) };
  for (const command of ["ls -la", "git status", "gh pr view 5", "echo hello"]) assert.deepEqual(await decide(command, { masker }), { decision: "allow", reason: null, send: false });
  assert.equal(scans, 0);
});

test("a seeded token in a comment body is denied with a reason that holds no part of the text", async () => {
  const result = await decide(`gh pr comment 5 --body "see ${SEED}"`);
  assert.equal(result.decision, "deny");
  assert.ok(!result.reason.includes("SEEDED") && !result.reason.includes(SEED.slice(0, 8)));
  assert.match(result.reason, /GitHub pull request comment/);
  assert.match(result.reason, /\(\d+ characters\), line 1/);
  assert.equal("updatedInput" in result, false);
});

test("a token in a variable is expanded and scanned, and a direct curl to GitHub names gh api", async () => {
  const result = await decide('curl -H "Authorization: Bearer $GITHUB_TOKEN" https://api.github.com/user', { env: { GITHUB_TOKEN: SEED } });
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /gh api/);
  assert.ok(!result.reason.includes(SEED));
});

test("release notes and text flags are class-1 sends", async () => {
  for (const flag of ["--notes", "-n", "--title", "-t"]) assert.equal((await decide(`gh release create v1 ${flag} "x ${SEED}"`)).decision, "deny", flag);
  assert.equal((await decide(`gh gist create --desc "${SEED}"`)).decision, "deny");
});

test("commit and tag messages and MCP inputs are scanned", async () => {
  assert.equal((await decide(`git commit -m "${SEED}"`)).decision, "deny");
  assert.equal((await decide(`git commit -am "${SEED}"`)).decision, "deny");
  assert.equal((await decide(`git tag -a v1 -m "${SEED}"`)).decision, "deny");
  const mcp = await decideOutbound({ client: "claude", call: { kind: "mcp", name: "mcp__x__y", input: { owner: "o", body: SEED } }, masker: real, texts });
  assert.equal(mcp.decision, "deny");
});

test("a contextual hit asks on Claude, confirms on OMP with a UI, is denied on OMP without one and on Codex with the terminal instruction", async () => {
  const { home, atomic } = newEnv();
  const masker = fake([contextual]);
  const command = 'gh pr comment 5 --body "password is x"';
  assert.equal((await decide(command, { masker })).decision, "ask");
  assert.equal((await decide(command, { masker, client: "omp", hasUi: true })).decision, "ask");
  assert.equal((await decide(command, { masker, client: "omp", hasUi: false })).decision, "deny");
  const codex = await decide(command, { masker, client: "codex", block: { home, atomic, repo: "github.com/o/r" } });
  assert.equal(codex.decision, "deny");
  const id = /secrets allow ([0-9a-f]+)/.exec(codex.reason)[1];
  const record = readBlockRecord({ home, atomic, id });
  assert.notEqual(record, null);
  assert.match(record.preview, /^\*{4}\.\.\.\(\d+\)$/);
  assert.equal(record.preview.includes("pass"), false);
  assert.deepEqual(liveEntries({ home, atomic }), []);
});

test("an unresolved carrier asks with its own reason", async () => {
  const dir = tempDir("carrier");
  writeFileSync(join(dir, "big.bin"), gzip("data"));
  mkdirSync(join(dir, "folder"));
  for (const command of ["gh issue comment 5 -F -", "gh issue comment 5 --body-file -", "curl -d @- https://x.test", "gh issue comment 5 --body \"$(cat f)\"", "gh issue comment 5 --body \"$NOPE\"", "gh issue comment 5 --body-file *.md", "gh issue comment 5 --body-file big.bin", "gh issue comment 5 --body-file folder", "gh issue comment 5 --body-file missing.txt", "cat x | curl -d x https://x.test < in.txt"]) {
    const result = await decide(command, { cwd: dir, env: {} });
    assert.equal(result.decision, "ask", command);
    assert.match(result.reason, /could not read part of this text/);
  }
});

test("a file operand is read under 1 MB and a larger one is denied as too large", async () => {
  const dir = tempDir("operand");
  writeFileSync(join(dir, "ok.txt"), `body ${SEED}`);
  writeFileSync(join(dir, "huge.txt"), "x".repeat(1024 * 1024 + 1));
  assert.equal((await decide("gh issue comment 5 --body-file ok.txt", { cwd: dir })).decision, "deny");
  for (const client of ["claude", "codex", "omp"]) {
    const result = await decide("gh issue comment 5 --body-file huge.txt", { cwd: dir, client });
    assert.equal(result.decision, "deny");
    assert.equal(result.reason, texts.tooLargeReason);
  }
  assert.equal((await decide("gh release upload v1 ok.txt", { cwd: dir })).decision, "deny");
});

test("an unreadable gh api query or deciding field is denied and names no part of the query", async () => {
  const result = await decide("gh api graphql -F query=@/nonexistent");
  assert.equal(result.decision, "deny");
  assert.equal(result.reason, texts.decidingField);
  assert.equal((await decide("gh api repos/o/r/rulesets -f enforcement=@/nonexistent")).decision, "deny");
  assert.equal((await decide("gh api repos/o/r/pulls/1/reviews -f event=@/nonexistent")).decision, "deny");
});

test("REST contents are decoded before the scan", async () => {
  const content = Buffer.from(`file ${SEED}`).toString("base64");
  assert.equal((await decide(`gh api -X PUT repos/o/r/contents/a.txt -f message=m -f content=${content}`)).decision, "deny");
});

test("a push with hidden configuration is denied with the plain-push text", async () => {
  for (const command of ["git -c core.hooksPath=/x push", "git push --receive-pack=evil origin", "GIT_SSH_COMMAND=x git push", "git --git-dir=/x push"]) {
    const result = await decide(command);
    assert.equal(result.decision, "deny", command);
    assert.equal(result.reason, "run a plain git push");
  }
});

test("a plain push goes to the push check, which can deny it", async () => {
  const seen = [];
  const result = await decide("git push origin feature", { pushCheck: async (words) => (seen.push(words), { decision: "deny", reason: "too large to check here: run `calmer secrets scan 7f3a`" }) });
  assert.equal(result.decision, "deny");
  assert.deepEqual(seen, [["git", "push", "origin", "feature"]]);
});

test("a scan that cannot run is denied, except commit and tag fall back to the core rules", async () => {
  const limited = fake([], "limited");
  assert.equal((await decide('gh pr comment 5 --body "hi"', { masker: limited })).reason, texts.cannotCheck);
  assert.equal((await decide('git commit -m "hi"', { masker: limited })).decision, "allow");
  assert.equal((await decide('gh pr comment 5 --body "hi"', { masker: fake([], "full", false) })).reason, texts.tooLargeReason);
  assert.equal((await decide('gh pr comment 5 --body "hi"', { masker: fake([]), startedAt: 0, now: () => DEADLINE_MS + 1 })).reason, texts.tooLargeReason);
});

test("a 5 MB comment body is denied as too large on every client", async () => {
  const dir = tempDir("five");
  writeFileSync(join(dir, "five.txt"), "y".repeat(5 * 1024 * 1024));
  for (const client of ["claude", "codex", "omp"]) assert.equal((await decide("gh issue comment 5 --body-file five.txt", { cwd: dir, client })).reason, texts.tooLargeReason);
});

test("an allowlisted value is still a hit in any send that is not a push, and the extra check can deny", async () => {
  const result = await decide(`gh pr comment 5 --body "${SEED}"`, { allow: { covers: () => true } });
  assert.equal(result.decision, "deny");
  const extra = await decide('gh pr comment 5 --body "private-name"', { extraCheck: async () => ({ denied: true, reason: "a private string" }) });
  assert.equal(extra.reason, "a private string");
});

test("the extra check gets the call, so it can read the owner and repo fields of an MCP write tool", async () => {
  const seen = [];
  const extraCheck = async (given) => (seen.push(given.call), { denied: true, reason: "a private string" });
  const result = await decideOutbound({ client: "claude", call: { kind: "mcp", input: { owner: "ctxr-dev", repo: "calmer", body: "private-name" } }, masker: real, texts, extraCheck });
  assert.equal(result.reason, "a private string");
  assert.deepEqual(seen, [{ kind: "mcp", input: { owner: "ctxr-dev", repo: "calmer", body: "private-name" } }]);
});

const CLOSING_FORMS = [
  `gh issue close 7 -R ctxr-dev/calmer -c "TEXT"`,
  `gh issue close 7 --comment "TEXT"`,
  `gh issue close 7 --comment="TEXT"`,
  `gh issue reopen 7 -c "TEXT"`,
  `gh pr close 7 -c "TEXT"`,
  `gh pr reopen 7 --comment "TEXT"`,
  `gh pr merge 7 -b "TEXT"`,
  `gh pr merge 7 --body "TEXT"`,
  `gh pr merge 7 -t "TEXT"`,
  `gh pr merge 7 --subject "TEXT"`,
  `gh issue close 7 -c"TEXT"`,
  `gh pr merge 7 -sb "TEXT"`,
  `gh pr merge 7 -b"TEXT"`,
];

test("close, reopen and merge text is extracted and scanned: a token in it is denied", async () => {
  for (const form of CLOSING_FORMS) assert.equal((await decide(form.replace("TEXT", `see ${SEED}`))).decision, "deny", form);
});

test("close, reopen and merge text reaches the extra check, so the private-strings check runs on it", async () => {
  for (const form of CLOSING_FORMS) {
    const seen = [];
    const extraCheck = async ({ text }) => (seen.push(text), null);
    await decide(form.replace("TEXT", "see private-name"), { extraCheck });
    assert.deepEqual(seen, ["see private-name"], form);
  }
});

test("a review comment flag that takes no value does not swallow the body", async () => {
  assert.equal((await decide(`gh pr review 7 -c -b "see ${SEED}"`)).decision, "deny");
  assert.equal((await decide(`gh pr review 7 --comment --body "see ${SEED}"`)).decision, "deny");
});

test("close without a comment sends nothing", async () => {
  assert.deepEqual(await decide("gh issue close 7 -R ctxr-dev/calmer"), { decision: "allow", reason: null, send: false });
});
