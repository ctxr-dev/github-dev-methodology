import assert from "node:assert/strict";
import { test } from "node:test";
import { urlIdentity } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, ids, setup } from "./push-world.mjs";

function twoBranches() {
  const world = setup();
  const { work } = world;
  git(work, "checkout", "-q", "-b", "feature");
  const feature = commitFile(work, "f.txt", "feature\n");
  git(work, "tag", "light", feature);
  git(work, "checkout", "-q", "main");
  const main = commitFile(work, "m.txt", "main\n");
  return { ...world, feature, main };
}

const sortedTips = (...list) => [...list].sort();

test("C75: each push shape resolves to the tips of the refs it names", () => {
  const { work, feature, main, resolve, bare } = twoBranches();
  const shapes = [
    ["bare", [], [main]],
    ["named remote", ["origin"], [main]],
    ["HEAD:x", ["origin", "HEAD:refs/heads/x"], [main]],
    ["+x", ["origin", "+feature"], [feature]],
    ["-u", ["-u", "origin", "feature"], [feature]],
    ["two refs", ["origin", "main", "feature"], sortedTips(feature, main)],
    ["--all", ["origin", "--all"], sortedTips(feature, main)],
    ["--tags", ["origin", "--tags"], [feature]],
    ["a URL", [bare], [main]],
    ["--mirror", ["--mirror", "origin"], sortedTips(feature, main, git(work, "rev-parse", "origin/main"))],
  ];
  for (const [name, words, tips] of shapes) assert.deepEqual(resolve(...words).tips, tips, name);
});

test("C75: a delete has an empty range and is not denied", async () => {
  const { resolve, deps } = twoBranches();
  const resolved = resolve("origin", ":feature");
  assert.deepEqual([resolved.ok, resolved.tips, resolved.commits.length], [true, [], 0]);
  assert.equal((await checkPush({ ...deps, words: ["git", "push", "origin", ":feature"] })).decision, "allow");
});

test("C75: an unknown target reads the superset of every branch and tag that no remote has", () => {
  const { work, resolve, feature, main } = twoBranches();
  git(work, "remote", "remove", "origin");
  const resolved = resolve();
  assert.equal(resolved.target.kind, "unknown");
  assert.deepEqual(ids(resolved.commits).includes(feature), true);
  assert.deepEqual(ids(resolved.commits).includes(main), true);
});

test("C75: a remote that pushInsteadOf rewrites resolves to the remote behind it", () => {
  const { work, bare, resolve } = twoBranches();
  git(work, "remote", "add", "alias", "https://example.test/acme/shop.git");
  git(work, "config", `url.${bare}.pushInsteadOf`, "https://example.test/acme/shop.git");
  const behind = resolve("alias");
  assert.equal(behind.target.kind, "named");
  assert.equal(behind.urlIdentity, urlIdentity(bare));
  assert.equal(behind.urlIdentity, resolve("origin").urlIdentity);
});

test("C79: a remote-tracking ref of another remote hides no commit from a push to a different remote or to a URL", () => {
  const { work, bare, main, resolve } = twoBranches();
  git(work, "remote", "add", "upstream", bare);
  git(work, "update-ref", "refs/remotes/origin/sneaky", main);
  assert.ok(ids(resolve("upstream").commits).includes(main));
  assert.ok(ids(resolve(bare).commits).includes(main));
  assert.equal(ids(resolve("origin").commits).includes(main), false);
});

test("C79: a push to a bare URL reads everything that the pushed refs reach", () => {
  const { bare, resolve, main } = twoBranches();
  const all = ids(resolve("--all", bare).commits);
  assert.equal(all.length, 3);
  assert.ok(all.includes(main));
});

test("C114: a replace ref cannot hide a commit that holds a token", async () => {
  const { work, deps } = setup();
  const base = git(work, "rev-parse", "HEAD");
  const secret = commitFile(work, "s.txt", `token ${SEED}\n`);
  git(work, "replace", secret, base);
  const result = await checkPush(deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /\(\d+ characters\)/);
});

test("C114: a blob pushed as a tag and an unresolvable refspec are denied as unreadable with a push record", async () => {
  const { work, deps } = setup();
  const blob = git(work, "rev-parse", "HEAD:README.md");
  for (const spec of [`${blob}:refs/tags/t`, "no-such-branch:refs/heads/x"]) {
    const denied = await checkPush({ ...deps, words: ["git", "push", "origin", spec] });
    assert.equal(denied.decision, "deny", spec);
    assert.match(denied.reason, /^could not read the push; run `calmer secrets scan [0-9a-f]{16}`$/);
  }
});

test("C114: push.followTags adds the tags that point into the range", () => {
  const { work, resolve } = setup();
  git(work, "checkout", "-q", "--detach");
  const other = commitFile(work, "o.txt", "o\n");
  git(work, "tag", "-a", "-m", "annotated", "v1", other);
  git(work, "checkout", "-q", "main");
  commitFile(work, "m.txt", "m\n");
  const tag = git(work, "rev-parse", "v1");
  assert.equal(ids(resolve("origin").commits).includes(other), false);
  git(work, "config", "push.followTags", "true");
  assert.ok(ids(resolve("origin").commits).includes(other));
  assert.notEqual(tag, other);
});

test("C116: the tips of the remote-tracking refs are part of the record, so a remote that moved gets a record of its own", () => {
  const { work, resolve } = setup();
  commitFile(work, "a.txt", "a\n");
  const before = resolve("origin");
  git(work, "update-ref", "refs/remotes/origin/other", git(work, "rev-parse", "HEAD"));
  const after = resolve("origin");
  assert.deepEqual(before.tips, after.tips);
  assert.notDeepEqual(before.trackingTips, after.trackingTips);
});
