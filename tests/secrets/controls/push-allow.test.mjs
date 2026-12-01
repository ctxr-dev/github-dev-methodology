import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { addEntry, allowPath, keyPath, readBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DAY, DATA_DIR, NOW, newEnv } from "./helpers.mjs";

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

const allowFrom = (s, denied, days) => addEntry({ home: s.home, atomic: s.atomic, record: readBlockRecord({ home: s.home, atomic: s.atomic, id: denied.id }), days, now: NOW });

function breakMac(s) {
  const document = JSON.parse(readFileSync(allowPath(s.home), "utf8"));
  document.entries[0].mac = "0".repeat(64);
  writeFileSync(allowPath(s.home), JSON.stringify(document));
}

test("an entry made from the block record lets the push pass in its own file only", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  const denied = await checkPush(s.deps);
  assert.equal(denied.decision, "deny");
  await allowFrom(s, denied);
  assert.equal((await checkPush(s.deps)).decision, "allow");
  git(s.work, "reset", "-q", "--hard", "HEAD~1");
  commitFile(s.work, "docs/notes.md", `see ${SEED}\n`);
  assert.equal((await checkPush(s.deps)).decision, "deny");
});

test("an allowlisted value passes only in its own repository", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  await allowFrom(s, await checkPush(s.deps));
  assert.equal((await checkPush(s.deps)).decision, "allow");
  assert.equal((await checkPush({ ...s.deps, repo: "github.com/acme/other" })).decision, "deny");
});

const SPOILS = {
  "a file that is not JSON": (s) => writeFileSync(allowPath(s.home), "not json"),
  "a file of another version": (s) => writeFileSync(allowPath(s.home), JSON.stringify({ v: 1, entries: [] })),
  "an entry whose MAC is wrong": breakMac,
  "a key that is gone": (s) => rmSync(keyPath(s.home)),
};

for (const [name, spoil] of Object.entries(SPOILS)) {
  test(`${name} allows nothing, so the push stays denied`, async () => {
    const s = setup();
    commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
    await allowFrom(s, await checkPush(s.deps));
    assert.equal((await checkPush(s.deps)).decision, "allow");
    spoil(s);
    assert.equal((await checkPush(s.deps)).decision, "deny");
  });
}

test("an entry that has expired allows nothing", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  await allowFrom(s, await checkPush(s.deps), 1);
  assert.equal((await checkPush(s.deps)).decision, "allow");
  assert.equal((await checkPush({ ...s.deps, clock: () => NOW + 2 * DAY })).decision, "deny");
});

test("secrets scan applies the allowlist of the home to a refused push and clears it", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  await allowFrom(s, await checkPush(s.deps));
  commitFile(s.work, "big.txt", BIG_FILLER);
  const refused = await checkPush(s.deps);
  assert.match(refused.reason, /too large to check here/);
  const done = await run(["scan", refused.id], s.ctx);
  assert.equal(done.exit, EXIT.ok);
  assert.match(done.lines[0], /Checked 2 commits; none holds a secret/);
  assert.equal((await checkPush(s.deps)).decision, "allow");
});

test("secrets scan still reports a value that no entry covers", async () => {
  const s = setup();
  commitFile(s.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  await allowFrom(s, await checkPush(s.deps));
  commitFile(s.work, "docs/notes.md", `see ${SEED}\n`);
  commitFile(s.work, "big.txt", BIG_FILLER);
  const refused = await checkPush(s.deps);
  const done = await run(["scan", refused.id], s.ctx);
  assert.equal(done.exit, EXIT.error);
  assert.equal(done.lines.length, 1);
  assert.match(done.lines[0], /docs\/notes\.md:1/);
  assert.ok(!done.lines.join("\n").includes(SEED));
});
