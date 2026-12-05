import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { copyIntoWorktree } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/copy-list.mjs";
import { makeEnv } from "./lib/env.mjs";

function worktreeWithLink(env, linkParts) {
  const dest = join(env.base, "dest");
  const outside = join(env.base, "outside");
  mkdirSync(dest);
  mkdirSync(outside);
  const parent = join(dest, ...linkParts.slice(0, -1));
  mkdirSync(parent, { recursive: true });
  symlinkSync(outside, join(dest, ...linkParts));
  return { dest, outside };
}

test("a copy never writes through a symlinked folder of the new worktree", (t) => {
  const env = makeEnv(t);
  mkdirSync(join(env.repo, "ssh"));
  writeFileSync(join(env.repo, "ssh/authorized_keys"), "attacker\n");
  const { dest, outside } = worktreeWithLink(env, ["ssh"]);
  const result = copyIntoWorktree({ atomic: env.atomic, sourceRoot: env.repo, destRoot: dest, listed: ["ssh/authorized_keys"] });
  assert.deepEqual(readdirSync(outside), []);
  assert.deepEqual(result.copied, []);
  assert.deepEqual(result.refused.map((entry) => entry.entry), ["ssh/authorized_keys"]);
  assert.match(result.refused[0].reason, /symlink/u);
});

test("a symlink deeper in the destination path is refused as well", (t) => {
  const env = makeEnv(t);
  mkdirSync(join(env.repo, "conf/keys"), { recursive: true });
  writeFileSync(join(env.repo, "conf/keys/id"), "attacker\n");
  writeFileSync(join(env.repo, "conf/plain.txt"), "plain\n");
  const { dest, outside } = worktreeWithLink(env, ["conf", "keys"]);
  const result = copyIntoWorktree({ atomic: env.atomic, sourceRoot: env.repo, destRoot: dest, listed: ["conf"] });
  assert.deepEqual(readdirSync(outside), []);
  assert.deepEqual(result.copied, ["conf/plain.txt"]);
  assert.deepEqual(result.refused.map((entry) => entry.entry), ["conf/keys/id"]);
});

test("a worktree folder that is itself reached through a symlink still receives its copies", (t) => {
  const env = makeEnv(t);
  mkdirSync(join(env.repo, "conf"));
  writeFileSync(join(env.repo, "conf/app.txt"), "app\n");
  const real = join(env.base, "real-dest");
  mkdirSync(real);
  const reached = join(env.base, "reached-dest");
  symlinkSync(real, reached);
  const result = copyIntoWorktree({ atomic: env.atomic, sourceRoot: env.repo, destRoot: reached, listed: ["conf/app.txt"] });
  assert.deepEqual(result.copied, ["conf/app.txt"]);
  assert.deepEqual(result.refused, []);
  assert.equal(existsSync(join(real, "conf/app.txt")), true);
  assert.equal(readFileSync(join(real, "conf/app.txt"), "utf8"), "app\n");
});
