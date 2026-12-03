import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { judgeSecrets } from "../../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { loadKey, readBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { TAG_CHAIN_CAP } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo, tagObject } from "./gitfix.mjs";
import { DATA_DIR, NOW, allowUntilClear, newEnv, tempDir } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";
const MESSAGE = `release\n\nrotate ${SEED}\n`;
const CLEAN = "release\n\nnothing to hide here\n";
const SECRET_REASON = /\(\d+ characters\), line 3/;
const UNREADABLE_REASON = /^could not read the push; run `calmer secrets scan [0-9a-f]{16}`$/;
const SIGNATURE = [
  "-----BEGIN SSH SIGNATURE-----",
  "U1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgFE57hWBr1kuz5hNWbyhjlzL7x8",
  "gzStTiRkp1/RT+SnEAAAADZ2l0AAAAAAAAAAZzaGE1MTIAAABTAAAAC3NzaC1lZDI1NTE5",
  "AAAAQL+SQCVoiKpMy7lx+Pr/5xJxBVYl51ksrX/grX03mqYCHDaqSp1Dj/cnUmN1+0GOzt",
  "2Ouz5cMiRe5yvYa9iHXQ0=",
  "-----END SSH SIGNATURE-----",
  "",
].join("\n");
const noToken = (answer) => !JSON.stringify(answer).includes(SEED) && !JSON.stringify(answer).includes("SEEDED");

function setup(over = {}) {
  const env = newEnv();
  const repo = makeRepo();
  const exec = execFor(env.home);
  const ports = { home: env.home, exec, masker: env.masker, env: {}, now: () => NOW, ...over };
  const call = (text) => ({ tool: "Bash", kind: "shell", text, paths: [], name: null, fields: null, cwd: repo.work, sessionId: "s1", mode: null, hasUI: null });
  const push = (words) => judgeSecrets({ client: "claude", payload: {}, call: call(`git push ${words}`), ports });
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  return { ...env, ...repo, exec, push, deps, ctx: { ...env, now: NOW, texts: TEXTS, exec, cwd: repo.work, root: repo.work, repo: REPO } };
}

function annotate(work, name, message, target = "HEAD") {
  const file = join(tempDir("tag-message"), "message.txt");
  writeFileSync(file, message);
  git(work, "tag", "-a", "-F", file, name, target);
}

function chain(work, depth, innermost) {
  let target = git(work, "rev-parse", "HEAD");
  let type = "commit";
  for (let level = 1; level <= depth; level += 1) {
    target = tagObject(work, `level${level}`, target, type, level === 1 ? innermost : CLEAN);
    type = "tag";
  }
  for (let level = 1; level < depth; level += 1) git(work, "update-ref", "-d", `refs/tags/level${level}`);
  return `level${depth}`;
}

async function assertDenied(s, words) {
  const found = await s.push(words);
  assert.equal(found?.d, "deny", words);
  assert.match(found.r, SECRET_REASON, words);
  assert.ok(noToken(found), words);
  return found;
}

const SHAPES = [
  ["a tag named", "origin v1"],
  ["a full tag ref", "origin refs/tags/v1"],
  ["the tag shorthand", "origin tag v1"],
  ["a renamed tag", "origin v1:refs/tags/v2"],
  ["a tag pushed to a branch name", "origin v1:refs/heads/from-tag"],
  ["--tags after the remote", "origin --tags"],
  ["--tags before the remote", "--tags origin"],
  ["--tags with no remote", "--tags"],
  ["--follow-tags", "--follow-tags origin main"],
  ["--follow-tags with no operands", "--follow-tags"],
  ["--follow-tags with a force prefix", "--follow-tags origin +main"],
  ["a tags glob", "origin refs/tags/*"],
  ["a tags glob with a destination", "origin refs/tags/*:refs/tags/*"],
  ["a wider glob", "origin refs/*:refs/*"],
  ["--mirror", "--mirror origin"],
  ["--all with --tags", "--all --tags origin"],
];

for (const [name, words] of SHAPES) {
  test(`a push by ${name} reads the message of an annotated tag and is denied with the reason of a commit message`, async () => {
    const s = setup();
    annotate(s.work, "v1", MESSAGE);
    await assertDenied(s, words);
  });
}

test("the config push.followTags makes a plain push read the annotated tags too", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  assert.equal(await s.push("origin main"), null);
  git(s.work, "config", "push.followTags", "yes");
  await assertDenied(s, "origin main");
});

test("--no-follow-tags turns the config off, so the tags are not read", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  git(s.work, "config", "push.followTags", "true");
  assert.equal(await s.push("--no-follow-tags origin main"), null);
});

test("a tag that the push does not send is not read", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  assert.equal(await s.push("origin main"), null);
  assert.equal(await s.push("origin HEAD"), null);
});

test("a clean annotated tag and a lightweight tag push in every shape", async () => {
  const s = setup();
  annotate(s.work, "v1", CLEAN);
  git(s.work, "tag", "light");
  for (const words of ["origin v1", "origin light", "--tags origin", "--follow-tags origin main", "origin refs/tags/*", "--mirror origin", "origin tag v1"]) {
    assert.equal(await s.push(words), null, words);
  }
});

test("a lightweight tag on a commit with a clean message sends nothing that was not read", async () => {
  const s = setup();
  commitFile(s.work, "later.txt", "later\n", "chore: later");
  git(s.work, "tag", "light");
  assert.equal(await s.push("origin light"), null);
});

test("a commit that is denied for its message is still denied when a tag is pushed with it", async () => {
  const s = setup();
  commitFile(s.work, "later.txt", "later\n", `chore: rotate ${SEED}`);
  annotate(s.work, "v1", CLEAN);
  assert.equal((await s.push("--follow-tags origin main")).d, "deny");
});

test("the hit of a tag message is saved under its own file label and no value", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  const found = await assertDenied(s, "origin v1");
  const id = /calmer secrets allow ([0-9a-f]+)/.exec(found.r)?.[1];
  const record = readBlockRecord({ home: s.home, atomic: s.atomic, id });
  assert.equal(record.file, "tag message");
  assert.ok(!JSON.stringify(record).includes(SEED));
});

test("an entry made from the block record of a tag message lets that value through in tag messages only", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  assert.equal((await s.push("origin v1")).d, "deny");
  await allowUntilClear(s, async () => {
    const denied = await s.push("origin v1");
    return denied === null ? null : /calmer secrets allow ([0-9a-f]+)/.exec(denied.r)[1];
  });
  assert.equal(await s.push("origin v1"), null);
  annotate(s.work, "v2", MESSAGE);
  assert.equal(await s.push("--tags origin"), null);
  commitFile(s.work, "later.txt", "later\n", `chore: rotate ${SEED}`);
  assert.equal((await s.push("origin main")).d, "deny");
});

test("a signed tag is read through its message, and a clean signed tag is not mistaken for a secret", async () => {
  const s = setup();
  const commit = git(s.work, "rev-parse", "HEAD");
  tagObject(s.work, "signed", commit, "commit", `${MESSAGE}${SIGNATURE}`);
  await assertDenied(s, "origin signed");
  git(s.work, "update-ref", "-d", "refs/tags/signed");
  tagObject(s.work, "clean-signed", commit, "commit", `${CLEAN}${SIGNATURE}`);
  assert.equal(await s.push("origin clean-signed"), null);
  assert.equal(await s.push("--tags origin"), null);
});

test("a token inside the signature block of a signed tag is found too", async () => {
  const s = setup();
  const hidden = SIGNATURE.replace("AAAAQL+SQCVoiKpMy7lx", `\n${SEED}\n`);
  tagObject(s.work, "signed", git(s.work, "rev-parse", "HEAD"), "commit", `${CLEAN}${hidden}`);
  const found = await s.push("origin signed");
  assert.equal(found?.d, "deny");
  assert.ok(noToken(found));
});

test("the secret of the inner tag of a tag of a tag is found when the outer tag is pushed", async () => {
  const s = setup();
  const outer = chain(s.work, 3, MESSAGE);
  await assertDenied(s, `origin ${outer}`);
});

test("a chain of tags with clean messages pushes", async () => {
  const s = setup();
  const outer = chain(s.work, 3, CLEAN);
  assert.equal(await s.push(`origin ${outer}`), null);
});

test("a chain of tags deeper than the cap is denied as unreadable", async () => {
  const s = setup();
  const outer = chain(s.work, TAG_CHAIN_CAP + 1, CLEAN);
  const refused = await checkPush({ ...s.deps, words: ["git", "push", "origin", outer] });
  assert.equal(refused.decision, "deny");
  assert.match(refused.reason, UNREADABLE_REASON);
});

test("a cleared record of a push of the commit does not clear a push of an annotated tag at that commit", async () => {
  const s = setup();
  commitFile(s.work, "later.txt", "later\n", "chore: later");
  const cut = await checkPush({ ...s.deps, words: ["git", "push", "origin", "main"], deadlineMs: -1 });
  assert.equal(cut.decision, "deny");
  assert.equal((await run(["scan", cut.id], s.ctx)).exit, EXIT.ok);
  assert.equal((await checkPush({ ...s.deps, words: ["git", "push", "origin", "main"] })).decision, "allow");
  annotate(s.work, "v1", MESSAGE);
  const tagged = await checkPush({ ...s.deps, words: ["git", "push", "origin", "v1"] });
  assert.equal(tagged.decision, "deny");
  assert.match(tagged.reason, SECRET_REASON);
});

test("the record of a refused tag push holds the tag object and the scan by id lists the hit with the tag and no value", async () => {
  const s = setup();
  annotate(s.work, "v1", MESSAGE);
  const tag = git(s.work, "rev-parse", "v1");
  const cut = await checkPush({ ...s.deps, words: ["git", "push", "origin", "v1"], deadlineMs: -1 });
  assert.equal(cut.decision, "deny");
  assert.match(cut.reason, /^too large to check here: run `calmer secrets scan [0-9a-f]{16}`$/);
  assert.ok(readPushRecord({ home: s.home, atomic: s.atomic, key: loadKey(s.home), id: cut.id }).record.tips.includes(tag));
  const done = await run(["scan", cut.id], s.ctx);
  assert.equal(done.exit, EXIT.error);
  assert.ok(done.lines.length > 0);
  assert.ok(done.lines.every((line) => line.startsWith(`${tag.slice(0, 12)} tag message:3 `)), done.lines.join("\n"));
  assert.ok(!done.lines.join("\n").includes(SEED));
});

test("the scan by id clears a clean tag push so that the next push of it goes through", async () => {
  const s = setup();
  annotate(s.work, "v1", CLEAN);
  const cut = await checkPush({ ...s.deps, words: ["git", "push", "origin", "v1"], deadlineMs: -1 });
  assert.equal(cut.decision, "deny");
  assert.equal((await run(["scan", cut.id], s.ctx)).exit, EXIT.ok);
  const again = await checkPush({ ...s.deps, words: ["git", "push", "origin", "v1"] });
  assert.equal(again.decision, "allow");
  assert.equal(again.id, cut.id);
});
