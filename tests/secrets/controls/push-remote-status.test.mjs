import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { recordRemote, urlIdentity } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";

test("a named remote that is not recorded is read with the bare-URL range, and a recorded one only for what it lacks", async () => {
  const env = newEnv();
  const repo = makeRepo();
  commitFile(repo.work, "old.txt", `token ${SEED}\n`);
  git(repo.work, "push", "-q", "origin", "main");
  commitFile(repo.work, "new.txt", "nothing secret\n");
  const exec = execFor(env.home);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  const widened = await checkPush(deps);
  assert.equal(widened.decision, "deny");
  assert.match(widened.reason, /\(\d+ characters\)/);
  const key = await ensureKey(env);
  assert.deepEqual(await recordRemote({ ...env, key, repo: REPO, name: "origin", urlId: urlIdentity(repo.bare) }), { written: true });
  assert.equal((await checkPush(deps)).decision, "allow");
});
