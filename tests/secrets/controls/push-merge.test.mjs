import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";
const binary = (tail) => Buffer.concat([Buffer.from([0, 1, 2, 3]), Buffer.from(tail)]);

function setup() {
  const env = newEnv();
  const repo = makeRepo();
  const exec = execFor(env.home);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  return { ...env, ...repo, exec, deps, ctx: { ...env, now: NOW, texts: TEXTS, exec, cwd: repo.work, root: repo.work, repo: REPO } };
}

function mergeWithBinaryConflict(work) {
  commitFile(work, "blob.bin", binary("base"), "chore: base blob");
  git(work, "push", "-q", "origin", "main");
  git(work, "switch", "-q", "-c", "feature");
  commitFile(work, "blob.bin", binary("feature"), "feat: feature blob");
  git(work, "switch", "-q", "main");
  commitFile(work, "blob.bin", binary("main-side"), "chore: other blob");
  try {
    git(work, "merge", "-q", "--no-ff", "-m", "merge: feature", "feature");
  } catch {
    commitFile(work, "blob.bin", binary("resolved"), "merge: feature");
    return;
  }
  throw new Error("the merge was expected to conflict on the binary file");
}

test("a binary file that a merge commit changes is denied on the push and read again by scan by id", async () => {
  const s = setup();
  mergeWithBinaryConflict(s.work);
  const refused = await checkPush(s.deps);
  assert.equal(refused.decision, "deny");
  assert.equal(refused.reason, `too large or binary to check here: run \`calmer secrets scan ${refused.id}\``);
  const done = await run(["scan", refused.id], s.ctx);
  assert.equal(done.exit, EXIT.ok);
});
