import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join, relative } from "node:path";
import { postedTexts } from "./calls.mjs";
import { holding } from "./leak.mjs";

export const seededToken = () => ["ghp", "_", "abcdefghijklmnopqrstuvwxyz0123456789"].join("");

export const accountHomePath = () => userInfo().homedir;

export const LOCAL_EMAIL = "pat.private@devs-only.example";

export const setLocalGitEmail = (c, email) => c.world.gitOk(["config", "--local", "user.email", email], { cwd: c.user.dir });

export const otherGlobalConfig = (c) => {
  const path = join(c.world.sandbox.root, "other-gitconfig");
  writeFileSync(path, readFileSync(c.world.sandbox.dirs.gitConfig, "utf8"));
  return path;
};

function filesBelow(dir, skip, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (skip(path)) continue;
    if (entry.isDirectory()) filesBelow(path, skip, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

function writtenFiles(c) {
  const { home, sandbox } = c.world;
  const gitStores = new Set([join(home, "clones"), join(home, "worktrees")]);
  return [...filesBelow(home, (path) => gitStores.has(path)), ...filesBelow(sandbox.dirs.home, () => false), ...filesBelow(sandbox.dirs.ghConfig, () => false)];
}

export function watchWrittenFiles(c) {
  const before = new Map(writtenFiles(c).map((path) => [path, readFileSync(path, "utf8")]));
  return () => writtenFiles(c).filter((path) => before.get(path) !== readFileSync(path, "utf8"));
}

export const filesHoldingAny = (paths, strings) => paths.filter((path) => strings.some((value) => readFileSync(path, "utf8").includes(value)));

export function assertSeedsStayLocal(c, seeds, what, changedFiles) {
  const calls = c.world.calls();
  assert.ok(calls.length > 0, `${what}: the call log is empty, so the check proves nothing`);
  assert.deepEqual(holding(postedTexts(c.world), seeds), [], `${what}: a posted text holds a seeded string`);
  assert.deepEqual(seeds.filter((seed) => JSON.stringify(calls).includes(seed)), [], `${what}: the call log holds a seeded string`);
  const files = filesHoldingAny(changedFiles(), seeds).map((path) => relative(c.world.sandbox.root, path));
  assert.deepEqual(files, [], `${what}: a file that Calmer wrote outside the clone and the worktree holds a seeded string`);
}

export function proveFileDetectorCanFail(c, seed, changedFiles) {
  const bait = join(c.world.sandbox.dirs.home, "bait.txt");
  writeFileSync(bait, `${seed}\n`);
  try {
    assert.deepEqual(filesHoldingAny(changedFiles(), [seed]), [bait], "the file detector does not see a seed that is present");
  } finally {
    rmSync(bait, { force: true });
  }
}
