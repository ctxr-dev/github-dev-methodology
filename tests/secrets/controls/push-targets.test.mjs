import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, ids, setup } from "./push-world.mjs";
import { tempDir } from "./helpers.mjs";

const SECRET = /\(\d+ characters\)/;
const FOREIGN_TARGETS = ["github.com:acme/public.git", "pubrel.git", "pub", ".", "..", "../pub.git", "~/pub.git", "ext::sh -c true"];

function leakOnASecondRemote() {
  const world = setup();
  const { work } = world;
  const second = tempDir("upstream");
  git(second, "init", "-q", "--bare", "-b", "main");
  git(work, "remote", "add", "upstream", second);
  git(work, "switch", "-q", "-c", "private");
  const leak = commitFile(work, "leak.txt", `token ${SEED}\n`);
  git(work, "push", "-q", "upstream", "private");
  return { ...world, leak };
}

test("a target that is no configured remote is a URL and reads everything the pushed refs reach", async () => {
  const { resolve, deps, leak } = leakOnASecondRemote();
  for (const target of FOREIGN_TARGETS) {
    const resolved = resolve(target, "private");
    assert.equal(resolved.target.kind, "url", target);
    assert.ok(ids(resolved.commits).includes(leak), target);
    const denied = await checkPush({ ...deps, words: ["git", "push", target, "private"] });
    assert.equal(denied.decision, "deny", target);
    assert.match(denied.reason, SECRET, target);
  }
});

test("a configured remote keeps the range that its own tracking refs shorten", () => {
  const { resolve } = leakOnASecondRemote();
  const resolved = resolve("upstream", "private");
  assert.equal(resolved.target.kind, "named");
  assert.deepEqual(resolved.commits, []);
});

test("a push remote that the configuration sets to a URL is a URL", async () => {
  const { work, resolve, deps, leak } = leakOnASecondRemote();
  git(work, "config", "remote.pushDefault", "github.com:acme/public.git");
  const resolved = resolve();
  assert.equal(resolved.target.kind, "url");
  assert.ok(ids(resolved.commits).includes(leak));
  assert.equal((await checkPush(deps)).decision, "deny");
});

test("only a push with no target at all and no default reads the superset of what no remote has", () => {
  const { work, resolve, leak } = leakOnASecondRemote();
  git(work, "remote", "remove", "upstream");
  git(work, "remote", "remove", "origin");
  const resolved = resolve();
  assert.equal(resolved.target.kind, "unknown");
  assert.ok(ids(resolved.commits).includes(leak));
});
