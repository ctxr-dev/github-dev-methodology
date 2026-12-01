import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answers, ok } from "./cli.mjs";
import { createWorld } from "./world.mjs";

export const HOST = "github.com";
export const SLUG = "acme/widgets";
const EPOCH_FILE = /^\d+\.json$/;
const PIN_STAMP = /^\d{8}T\d{6}Z-[0-9a-f]{7}(?:-\d+)?$/;
const byEpoch = (a, b) => a.localeCompare(b, undefined, { numeric: true });

export function activated(t, { files } = {}) {
  const world = createWorld(t);
  const repo = files === undefined ? world.repo() : world.repo(SLUG, { files });
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  return { world, repo };
}

export const SESSIONS = Object.freeze({
  claude: (id) => ({ CLAUDE_CODE_SESSION_ID: id }),
  omp: (id) => ({ PI_SESSION_ID: id }),
  codex: (id) => ({ CODEX_THREAD_ID: id }),
});

export const layoutDir = (world, slug = SLUG) => join(world.home, "worktrees", HOST, ...slug.split("/"));
export const chainDir = (world, key, slug = SLUG) => join(world.home, "leases", HOST, ...slug.split("/"), key);

function listNames(dir) {
  try {
    return readdirSync(dir).sort(byEpoch);
  } catch {
    return [];
  }
}

export function readChain(world, key, slug = SLUG) {
  const dir = chainDir(world, key, slug);
  const names = listNames(dir);
  const records = names.filter((name) => EPOCH_FILE.test(name)).map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")));
  return {
    records,
    head: records.at(-1) ?? null,
    states: records.map((record) => `${record.epoch}:${record.state}`),
    aside: names.filter((name) => !EPOCH_FILE.test(name)),
  };
}

export const worktreeFolders = (world, slug = SLUG) => listNames(layoutDir(world, slug));

export function registered(world, cwd) {
  const porcelain = world.gitOk(["worktree", "list", "--porcelain"], { cwd });
  return porcelain.split(/\n\n+/).filter(Boolean).map((block) => {
    const item = { path: null, branch: null, locked: false, lockReason: null };
    for (const line of block.split("\n")) {
      const [word, ...rest] = line.split(" ");
      const value = rest.join(" ");
      if (word === "worktree") item.path = value;
      else if (word === "branch") item.branch = value.replace(/^refs\/heads\//, "");
      else if (word === "locked") Object.assign(item, { locked: true, lockReason: value === "" ? null : value });
    }
    return item;
  });
}

export const branchExists = (world, cwd, branch) => world.gitOk(["branch", "--list", branch], { cwd }) !== "";

export const pinsOf = (world, cwd, branch) => {
  const prefix = `refs/calmer/pruned/${branch}/`;
  return world
    .gitOk(["for-each-ref", "--format=%(refname) %(objectname)", prefix], { cwd })
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref, sha] = line.split(" ");
      return { ref, sha };
    })
    .filter(({ ref }) => PIN_STAMP.test(ref.slice(prefix.length)));
};

export const leaseSession = (result) => /^lease: \S+ \w+ by \w+ session (\S+) at /m.exec(result.stdout)?.[1] ?? null;

export const worktreeOf = (result) => /^worktree: (.+)$/m.exec(result.stdout)?.[1] ?? null;

export function claim(world, repo, { key, branch, session }) {
  const claimed = ok(world.calmer(["work", key, "--branch", branch], { cwd: repo.dir, extra: session }), `work ${key}`);
  return worktreeOf(claimed);
}

export function commitIn(world, tree, { file, text = "work\n", message }) {
  writeFileSync(join(tree, file), text);
  world.gitOk(["add", "-A"], { cwd: tree });
  world.gitOk(["commit", "-q", "-m", message], { cwd: tree });
  return world.gitOk(["rev-parse", "HEAD"], { cwd: tree });
}

export function squashIntoMain(world, repo, branch, message) {
  world.gitOk(["merge", "--squash", branch], { cwd: repo.dir });
  world.gitOk(["commit", "-q", "-m", message], { cwd: repo.dir });
  world.gitOk(["push", "-q", "origin", "main"], { cwd: repo.dir });
}

export function mergedHeld(world, repo, { key, branch, session, squash = false }) {
  const tree = claim(world, repo, { key, branch, session });
  const tip = commitIn(world, tree, { file: `${key}.txt`, message: `feat: ${key}` });
  if (squash) squashIntoMain(world, repo, branch, `squash ${key}`);
  else {
    world.gitOk(["merge", "-q", "--ff-only", branch], { cwd: repo.dir });
    world.gitOk(["push", "-q", "origin", "main"], { cwd: repo.dir });
  }
  return { tree, tip };
}

export function expectNoSecondWorktree(world, repo, { branch, path }) {
  const trees = registered(world, repo.dir);
  assert.equal(trees.filter((item) => item.branch === branch).length, 1, `one worktree holds ${branch}: ${JSON.stringify(trees)}`);
  assert.equal(trees.length, 2, `the main checkout and one worktree: ${JSON.stringify(trees)}`);
  assert.equal(trees.find((item) => item.branch === branch).path, path);
  assert.equal(existsSync(path), true);
}
