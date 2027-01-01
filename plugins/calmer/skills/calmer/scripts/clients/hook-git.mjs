import { createGit } from "../core/worktrees/git.mjs";
import { real } from "../core/worktrees/repository.mjs";
import { scopeBudgetMs } from "./hook-providers.mjs";

export const GIT_READ_LIMIT_MS = 30_000;

const FOLDER_READ = Object.freeze(["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir", "--symbolic-full-name", "HEAD"]);
const DEFAULT_REF = "refs/remotes/origin/HEAD";
const BRANCH_REF = "refs/heads/";
const ORIGIN_PREFIX = /^origin\//;

export class GitReadCut extends Error {
  constructor(message, { budgetSpent = false } = {}) {
    super(message);
    this.budgetSpent = budgetSpent;
  }
}

function readLimitMs(ports) {
  const left = scopeBudgetMs(ports);
  if (left === null) return GIT_READ_LIMIT_MS;
  if (left <= 0) throw new GitReadCut("calmer: no time is left for a git read", { budgetSpent: true });
  return Math.min(GIT_READ_LIMIT_MS, left);
}

const budgetedExec = (exec, ports) => Object.freeze({ ...exec, run: (tool, args, options = {}) => exec.run(tool, args, { ...options, timeout: readLimitMs(ports) }) });

const timedOut = (result) => result.error?.code === "ETIMEDOUT" || result.signal === "SIGTERM";

export function strictExec(exec, ports) {
  return Object.freeze({
    ...exec,
    run: (tool, args, options) => {
      const limit = readLimitMs(ports);
      const result = exec.run(tool, args, { ...options, timeout: limit });
      if (timedOut(result)) throw new GitReadCut("calmer: a git read ran out of time", { budgetSpent: limit < GIT_READ_LIMIT_MS });
      return result;
    },
  });
}

export function hookExec(exec, ports) {
  if (exec === undefined || exec === null) return exec;
  const strict = strictExec(exec, ports);
  let cut = null;
  return Object.freeze({
    ...exec,
    run: (tool, args, options) => {
      if (tool !== "git" || options?.timeout !== undefined) return exec.run(tool, args, options);
      try {
        return strict.run(tool, args, options);
      } catch (error) {
        if (error instanceof GitReadCut) cut ??= error;
        throw error;
      }
    },
    settled: () => {
      if (cut !== null) throw cut;
    },
  });
}

function readFolder(git, where) {
  const lines = git.text(where, FOLDER_READ)?.split("\n");
  if (lines === undefined || lines.length !== 4) return null;
  const [root, gitDir, commonDir, head] = lines;
  return Object.freeze({ root: real(root), gitDir: real(gitDir), commonDir: real(commonDir), branch: head.startsWith(BRANCH_REF) ? head.slice(BRANCH_REF.length) : null });
}

function readDefaultBranch(git, where) {
  const ref = git.text(where, ["symbolic-ref", "--short", DEFAULT_REF]);
  return ref === null ? null : ref.replace(ORIGIN_PREFIX, "");
}

function readRemote(git, where, operand) {
  const origin = git.text(where, ["remote", "get-url", "--", "origin"]);
  const push = git.text(where, ["remote", "get-url", "--push", "--all", "--", operand]);
  return { origin, push: push === null ? null : push.split("\n").filter((line) => line !== "") };
}

function oncePerFolder(read) {
  const seen = new Map();
  return (where) => {
    if (!seen.has(where)) seen.set(where, read(where));
    return seen.get(where);
  };
}

export function gitReader({ exec, ports }) {
  if (exec === undefined || exec === null) return null;
  const git = createGit({ exec: budgetedExec(exec, ports) });
  return Object.freeze({
    run: git.run,
    folderAt: oncePerFolder((where) => readFolder(git, where)),
    defaultBranchAt: oncePerFolder((where) => readDefaultBranch(git, where)),
    remoteAt: (where, operand) => readRemote(git, where, operand),
  });
}
