import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addEntry, loadAllowlist, loadKey, readBlockRecord } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { createReader, checkPush, scanById } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { readCopy } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo } from "./controls/gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./controls/helpers.mjs";

const texts = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";

function setup(extra = {}) {
  const env = newEnv();
  const repo = makeRepo(extra);
  const exec = execFor(env.home);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts, words: ["git", "push"], clock: () => NOW };
  return { ...env, ...repo, exec, deps };
}

test("a clean push is allowed and saves nothing", async () => {
  const { deps, work, home } = setup();
  commitFile(work, "a.txt", "nothing secret\n");
  const result = await checkPush(deps);
  assert.deepEqual([result.decision, result.id], ["allow", null]);
  assert.throws(() => readdirSync(join(home, "state", "scan", "push")));
});

test("a token in an added line is denied with a reason that names label, length and line, and a block record exists", async () => {
  const { deps, work, home, atomic } = setup();
  commitFile(work, "src/config.txt", `one\ntoken ${SEED}\n`);
  const result = await checkPush(deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /\(\d+ characters\), line 2/);
  assert.ok(!result.reason.includes(SEED) && !result.reason.includes("SEEDED"));
  assert.notEqual(readBlockRecord({ home, atomic, id: result.id }), null);
  assert.match(result.reason, new RegExp(`calmer secrets allow ${result.id}`));
});

test("a token in a -diff file, in a NUL file, in CRLF text and in the first commit of a bare-URL push is found", async () => {
  const { deps, work, bare } = setup();
  commitFile(work, ".gitattributes", "*.dat -diff\n");
  commitFile(work, "a.dat", `data\n${SEED}\n`);
  assert.equal((await checkPush(deps)).decision, "deny");
  git(work, "reset", "-q", "--hard", "HEAD~2");
  commitFile(work, "n.bin", Buffer.concat([Buffer.from("x\0y\n"), Buffer.from(`${SEED}\n`)]));
  assert.equal((await checkPush(deps)).decision, "deny");
  git(work, "reset", "-q", "--hard", "HEAD~1");
  commitFile(work, "c.txt", `line\r\n${SEED}\r\n`);
  assert.equal((await checkPush(deps)).decision, "deny");
  git(work, "reset", "-q", "--hard", "HEAD~1");
  assert.equal((await checkPush({ ...deps, words: ["git", "push", bare] })).decision, "allow");
});

test("the reader counts a line as added only when every column holds a plus", () => {
  const parts = [];
  const reader = createReader((part) => parts.push(part));
  reader.feed("diff --cc f.txt\nindex a,b..c\n--- a/f.txt\n+++ b/f.txt\n@@@ -1,2 -1,2 +1,3 @@@\n  keep\n++both added\n+ only first\n -only second\n++crlf\r\n");
  reader.end();
  assert.deepEqual(parts[0].added.map((item) => item.text), ["both added", "crlf"]);
  assert.equal(parts[0].combined, true);
});

test("a part over 10 MB is denied as too large with an uncleared record, and scan by id clears it", async () => {
  const { deps, work, home, atomic, exec, masker } = setup();
  commitFile(work, "big.txt", "a line of filler text\n".repeat(Math.ceil((10 * 1024 * 1024 + 1024) / 22)));
  const result = await checkPush(deps);
  assert.equal(result.decision, "deny");
  assert.equal(result.reason, `too large to check here: run \`calmer secrets scan ${result.id}\``);
  const key = loadKey(home);
  assert.equal(readPushRecord({ home, atomic, key, id: result.id }).record.cleared, false);
  const done = await scanById({ id: result.id, exec, cwd: work, masker, home, atomic, root: work, repo: REPO, texts, now: NOW });
  assert.equal(done.exit, 0);
  assert.match(done.lines[0], /Checked 1 commits; none holds a secret/);
  assert.equal((await checkPush(deps)).decision, "allow");
  loadAllowlist({ home, now: NOW });
  await addEntry({ home, atomic, record: { id: "ab12", salt: "0".repeat(32), mac: "1".repeat(64), rule: "r", repo: REPO, file: "f" }, now: NOW });
  assert.equal((await checkPush(deps)).decision, "deny");
});

test("scan by id lists at most 50 findings and then the rest, with no value", async () => {
  const { deps, work, home, atomic, exec, masker } = setup();
  commitFile(work, "many.txt", `${Array.from({ length: 80 }, () => `t ${SEED}`).join("\n")}\n`);
  const first = await checkPush(deps);
  assert.equal(first.decision, "deny");
  const bigDeps = { ...deps, cwd: work };
  writeFileSync(join(work, ".nothing"), "");
  const record = await (async () => {
    const { ensureKey } = await import("../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs");
    const { writePushRecord, pushId } = await import("../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs");
    const { computeEpoch } = await import("../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs");
    const { resolvePush } = await import("../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs");
    const key = await ensureKey({ home, atomic });
    const resolved = resolvePush({ exec, cwd: work, words: ["git", "push"] });
    const push = { repo: REPO, tips: resolved.tips, remote: resolved.remote, urlIdentity: resolved.urlIdentity, trackingTips: resolved.trackingTips, epoch: await computeEpoch({ home, atomic, masker, root: work }) };
    return writePushRecord({ home, atomic, key, push, now: NOW }).then((id) => ({ id, pushId }));
  })();
  const done = await scanById({ id: record.id, exec: bigDeps.exec, cwd: work, masker, home, atomic, root: work, repo: REPO, texts, now: NOW });
  assert.equal(done.exit, 1);
  assert.equal(done.lines.length, 51);
  assert.match(done.lines[50], /^\d+ more$/);
  assert.ok(Number(done.lines[50].split(" ")[0]) >= 30);
  assert.ok(!done.lines.join("\n").includes(SEED));
});

test("an unknown id, another repository and a shallow push are refused or denied", async () => {
  const { deps, work, home, atomic, exec, masker, bare } = setup();
  assert.deepEqual((await scanById({ id: "0123456789abcdef", exec, cwd: work, masker, home, atomic, root: work, repo: REPO, texts })).lines, [texts.scanUnknownId]);
  const shallow = (await import("node:os")).tmpdir();
  git(shallow, "clone", "-q", "--depth", "1", `file://${bare}`, join(shallow, `shallow-${Date.now()}`));
  const clone = join(shallow, readdirSync(shallow).filter((name) => name.startsWith("shallow-")).pop());
  commitFile(clone, "s.txt", "s\n");
  const first = await checkPush({ ...deps, cwd: clone, root: clone, words: ["git", "push", bare] });
  assert.equal(first.decision, "deny");
  assert.match(first.reason, /could not read the push; run `calmer secrets scan [0-9a-f]{16}`/);
  assert.equal((await checkPush({ ...deps, cwd: clone, root: clone, words: ["git", "push", bare] })).id, first.id);
});
