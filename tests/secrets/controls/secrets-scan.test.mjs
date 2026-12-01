import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../../plugins/calmer/skills/calmer/scripts/commands/secrets.mjs";
import { EXIT } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { ROOT } from "../core/maskers.mjs";
import { commitFile, execFor, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";

function commandContext() {
  const env = newEnv();
  const repo = makeRepo();
  const exec = execFor(env.home);
  return { env, repo, exec, ctx: { ...env, now: NOW, texts: TEXTS, exec, cwd: repo.work, root: repo.work, repo: REPO } };
}

test("scan with an id that has no record prints the unknown-id text and fails", async () => {
  const { ctx } = commandContext();
  const result = await run(["scan", "0123456789abcdef"], ctx);
  assert.equal(result.exit, EXIT.error);
  assert.deepEqual(result.lines, [TEXTS.scanUnknownId]);
});

test("scan clears the record of a push that was too large to check, and a push of another repository stays refused", async () => {
  const { env, repo, exec, ctx } = commandContext();
  commitFile(repo.work, "big.txt", "a line of filler text\n".repeat(Math.ceil((10 * 1024 * 1024 + 1024) / 22)));
  const refused = await checkPush({ ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW });
  assert.equal(refused.decision, "deny");
  const other = await run(["scan", refused.id], { ...ctx, repo: "github.com/acme/other" });
  assert.deepEqual([other.exit, other.lines], [EXIT.error, [TEXTS.scanOtherRepo]]);
  const done = await run(["scan", refused.id], ctx);
  assert.equal(done.exit, EXIT.ok);
  assert.match(done.lines[0], /Checked 1 commits; none holds a secret/);
  const again = await checkPush({ ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW });
  assert.equal(again.decision, "allow");
});

test("no file of core/secrets imports or names the switch store, so the masker reads no switch", () => {
  const dir = join(ROOT, "plugins", "calmer", "skills", "calmer", "scripts", "core", "secrets");
  for (const name of readdirSync(dir)) {
    assert.ok(!/switch\.mjs|readSwitches|writeSwitch/.test(readFileSync(join(dir, name), "utf8")), name);
  }
});
