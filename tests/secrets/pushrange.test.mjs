import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { GIT_ENV, parsePush, resolvePush } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";
import { commitFile, execFor, git, makeRepo } from "./controls/gitfix.mjs";
import { newEnv } from "./controls/helpers.mjs";

const PUSH = ["git", "push"];

test("parsePush reads the remote, refspecs and the flags that widen the range", () => {
  assert.deepEqual(parsePush(["git", "push", "--mirror", "origin"]).flags.mirror, true);
  const parsed = parsePush(["git", "push", "--tags", "--recurse-submodules=on-demand", "up", "a:b"]);
  assert.deepEqual([parsed.remoteArg, parsed.refspecs, parsed.flags.tags, parsed.flags.recurse], ["up", ["a:b"], true, "on-demand"]);
});

test("every git call of the range sets the two environment words", () => {
  const { home } = newEnv();
  const { work } = makeRepo();
  const seen = [];
  const base = execFor(home);
  const exec = { ...base, run: (tool, args, options) => (seen.push(options.env), base.run(tool, args, options)) };
  resolvePush({ exec, cwd: work, words: PUSH });
  assert.ok(seen.length > 3);
  for (const env of seen) assert.deepEqual([env.GIT_NO_REPLACE_OBJECTS, env.GIT_NO_LAZY_FETCH], ["1", "1"]);
  assert.equal(GIT_ENV.GIT_TERMINAL_PROMPT, "0");
  assert.ok(createExec && spawnSync);
});

test("the range holds only the commits that the target remote lacks, and a bare URL holds everything", () => {
  const { home } = newEnv();
  const { work, bare } = makeRepo();
  const exec = execFor(home);
  const second = commitFile(work, "b.txt", "b\n");
  const named = resolvePush({ exec, cwd: work, words: PUSH });
  assert.deepEqual(named.commits.map((commit) => commit.id), [second]);
  assert.equal(named.remote, "origin");
  assert.equal(resolvePush({ exec, cwd: work, words: [...PUSH, bare] }).commits.length, 2);
});

test("a secret in a pin ref does not block a push of another branch", () => {
  const { home } = newEnv();
  const { work } = makeRepo({ origin: false });
  const exec = execFor(home);
  git(work, "checkout", "-q", "-b", "pinned");
  const pinned = commitFile(work, "secret.txt", "pinned content\n");
  git(work, "update-ref", "refs/calmer/pruned", pinned);
  git(work, "checkout", "-q", "main");
  git(work, "branch", "-q", "-D", "pinned");
  const unknown = resolvePush({ exec, cwd: work, words: PUSH });
  assert.equal(unknown.target.kind, "unknown");
  assert.ok(!unknown.commits.some((commit) => commit.id === pinned));
});

test("--mirror reads every ref except the pins", () => {
  const { home } = newEnv();
  const { work } = makeRepo();
  const exec = execFor(home);
  git(work, "checkout", "-q", "-b", "side");
  const side = commitFile(work, "side.txt", "s\n");
  git(work, "checkout", "-q", "main");
  const mirror = resolvePush({ exec, cwd: work, words: [...PUSH, "--mirror", "origin"] });
  assert.ok(mirror.tips.includes(side));
});
