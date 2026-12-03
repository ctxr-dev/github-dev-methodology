import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { ensureKey, loadKey, readBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, allowUntilClear, newEnv, tempDir } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";
const BIG_FILLER = "a line of filler text\n".repeat(Math.ceil((10 * 1024 * 1024 + 1024) / 22));

function setup() {
  const env = newEnv();
  const repo = makeRepo();
  const exec = execFor(env.home);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  return { ...env, ...repo, exec, deps, ctx: { ...env, now: NOW, texts: TEXTS, exec, cwd: repo.work, root: repo.work, repo: REPO } };
}

function commitWithMessage(work, message) {
  commitFile(work, "notes.txt", "tidy\n");
  const file = join(tempDir("message"), "message.txt");
  writeFileSync(file, message);
  git(work, "commit", "-q", "--amend", "-F", file);
}

test("a push whose only hit is in the message of a commit is denied with a reason that names label, length and line", async () => {
  const s = setup();
  commitWithMessage(s.work, `chore: rotate\n\ndeploy ${SEED}\n`);
  const result = await checkPush(s.deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /\(\d+ characters\), line 3/);
  assert.ok(!result.reason.includes(SEED) && !result.reason.includes("SEEDED"));
  const record = readBlockRecord({ home: s.home, atomic: s.atomic, id: result.id });
  assert.equal(record.file, "commit message");
  assert.ok(!JSON.stringify(record).includes(SEED));
});

test("a clean message and a clean diff push", async () => {
  const s = setup();
  commitWithMessage(s.work, "chore: tidy the notes\n\nNo value here.\n");
  assert.deepEqual([(await checkPush(s.deps)).decision, (await checkPush(s.deps)).reason], ["allow", null]);
});

test("a commit whose diff and message both hold the token is reported for its diff first", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`, `chore: rotate ${SEED}`);
  const denied = await checkPush(s.deps);
  assert.equal(denied.decision, "deny");
  assert.equal(readBlockRecord({ home: s.home, atomic: s.atomic, id: denied.id }).file, "config/dev.env");
});

test("the message of a commit that the remote already has is not read again", async () => {
  const s = setup();
  await ensureKey({ home: s.home, atomic: s.atomic });
  assert.equal((await checkPush(s.deps)).decision, "allow");
  commitWithMessage(s.work, `chore: rotate ${SEED}\n`);
  assert.equal((await checkPush(s.deps)).decision, "deny");
  git(s.work, "push", "-q", "origin", "main");
  commitFile(s.work, "later.txt", "later\n", "chore: later");
  assert.equal((await checkPush(s.deps)).decision, "allow");
});

test("a push to a bare URL reads the message of every commit its refs reach", async () => {
  const s = setup();
  commitWithMessage(s.work, `chore: rotate ${SEED}\n`);
  commitFile(s.work, "later.txt", "later\n", "chore: later");
  assert.equal((await checkPush({ ...s.deps, words: ["git", "push", s.bare] })).decision, "deny");
});

test("the message of a merge commit is read", async () => {
  const s = setup();
  git(s.work, "switch", "-q", "-c", "feature");
  commitFile(s.work, "feature.txt", "feature\n", "feat: feature");
  git(s.work, "switch", "-q", "main");
  commitFile(s.work, "other.txt", "other\n", "chore: other");
  git(s.work, "merge", "-q", "--no-ff", "-m", `merge: bring in the feature ${SEED}`, "feature");
  assert.equal((await checkPush(s.deps)).decision, "deny");
});

test("an entry made from the block record of a message lets that value through in messages only", async () => {
  const s = setup();
  commitWithMessage(s.work, `chore: rotate ${SEED}\n`);
  assert.equal((await checkPush(s.deps)).decision, "deny");
  await allowUntilClear(s, async () => {
    const result = await checkPush(s.deps);
    return result.decision === "deny" ? result.id : null;
  });
  assert.equal((await checkPush(s.deps)).decision, "allow");
  commitFile(s.work, "docs/notes.md", `see ${SEED}\n`);
  assert.equal((await checkPush(s.deps)).decision, "deny");
});

test("a message over 10 MB is denied as too large with an uncleared record, and scan by id reads it all", async () => {
  const s = setup();
  commitWithMessage(s.work, `chore: long note\n\n${BIG_FILLER}`);
  const result = await checkPush(s.deps);
  assert.equal(result.decision, "deny");
  assert.equal(result.reason, `too large to check here: run \`calmer secrets scan ${result.id}\``);
  assert.equal(readPushRecord({ home: s.home, atomic: s.atomic, key: loadKey(s.home), id: result.id }).record.cleared, false);
  const done = await run(["scan", result.id], s.ctx);
  assert.equal(done.exit, EXIT.ok);
  assert.match(done.lines[0], /Checked 1 commits; none holds a secret/);
});

test("secrets scan lists a hit of a message with its commit and no value", async () => {
  const s = setup();
  commitWithMessage(s.work, `chore: rotate ${SEED}\n`);
  const head = git(s.work, "rev-parse", "HEAD");
  commitFile(s.work, "big.txt", BIG_FILLER);
  const refused = await checkPush(s.deps);
  const done = await run(["scan", refused.id], s.ctx);
  assert.equal(done.exit, EXIT.error);
  assert.ok(done.lines.length > 0);
  assert.ok(done.lines.every((line) => line.startsWith(`${head.slice(0, 12)} commit message:1 `)), done.lines.join("\n"));
  assert.ok(!done.lines.join("\n").includes(SEED));
});
