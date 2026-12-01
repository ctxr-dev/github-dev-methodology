import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { resolvePush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv } from "./helpers.mjs";

export const REPO = "github.com/acme/shop";
export const PUSH = ["git", "push"];
export const texts = readCopy(DATA_DIR);

export function setup(extra = {}) {
  const env = newEnv();
  const repo = makeRepo(extra);
  const exec = execFor(env.home);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts, words: PUSH, clock: () => NOW };
  return { ...env, ...repo, exec, deps, resolve: (...words) => resolvePush({ exec, cwd: repo.work, words: [...PUSH, ...words] }) };
}

export function scanArgs(world, id, extra = {}) {
  const { exec, work, masker, home, atomic } = world;
  return { id, exec, cwd: work, masker, home, atomic, root: work, repo: REPO, texts, now: NOW, ...extra };
}

export function shallowClone(bare) {
  const target = join(tmpdir(), `calmer-shallow-${process.pid}-${Math.random().toString(16).slice(2)}`);
  git(tmpdir(), "clone", "-q", "--depth", "1", `file://${bare}`, target);
  return target;
}

export const ids = (commits) => commits.map((commit) => commit.id).sort();

export { commitFile, git, NOW };
