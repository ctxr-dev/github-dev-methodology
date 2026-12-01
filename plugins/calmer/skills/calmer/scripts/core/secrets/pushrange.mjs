import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { urlIdentity } from "./scanrecord.mjs";

export const GIT_ENV = Object.freeze({ GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" });
const PIN_PREFIX = "refs/calmer/";
const BARE_URL = /^[a-z][a-z0-9+.-]*:\/\/|^[^\s/@]+@[^\s/:]+:|^\.{0,2}\//i;
const sorted = (list) => [...new Set(list)].sort();
const lines = (text) => String(text).split("\n").filter((line) => line !== "");

export const git = (exec, cwd, args, extra = {}) => exec.run("git", args, { cwd, env: GIT_ENV, ...extra });

export function parsePush(words) {
  const at = words.indexOf("push");
  const operands = [];
  const flags = { mirror: false, all: false, tags: false, recurse: null };
  for (const word of words.slice(at + 1)) {
    if (word === "--mirror") flags.mirror = true;
    else if (word === "--all" || word === "--branches") flags.all = true;
    else if (word === "--tags") flags.tags = true;
    else if (word === "--no-recurse-submodules") flags.recurse = "no";
    else if (word.startsWith("--recurse-submodules")) flags.recurse = word.split("=")[1] ?? "check";
    else if (!word.startsWith("-")) operands.push(word);
  }
  return { remoteArg: operands[0] ?? null, refspecs: operands.slice(1), flags };
}

const config = (exec, cwd, key) => {
  const found = git(exec, cwd, ["config", "--get", key]);
  return found.status === 0 ? found.stdout.trim() : null;
};

function refsUnder(exec, cwd, prefixes) {
  const found = git(exec, cwd, ["for-each-ref", "--format=%(refname)", ...prefixes]);
  return found.status === 0 ? lines(found.stdout).filter((ref) => !ref.startsWith(PIN_PREFIX)) : null;
}

function resolveTarget(exec, cwd, remoteArg) {
  if (remoteArg !== null && BARE_URL.test(remoteArg)) return { kind: "url", name: null, url: remoteArg };
  const remotes = lines(git(exec, cwd, ["remote"]).stdout);
  const branch = git(exec, cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]).stdout.trim();
  const name = remoteArg ?? config(exec, cwd, `branch.${branch}.pushRemote`) ?? config(exec, cwd, "remote.pushDefault") ?? config(exec, cwd, `branch.${branch}.remote`) ?? (remotes.includes("origin") ? "origin" : null);
  if (name === null || !remotes.includes(name)) return { kind: "unknown", name: remoteArg, url: null };
  return { kind: "named", name, url: git(exec, cwd, ["remote", "get-url", "--push", name]).stdout.trim() };
}

function pushedRefs(exec, cwd, parsed) {
  const { flags, refspecs } = parsed;
  if (flags.mirror) return refsUnder(exec, cwd, []);
  const refs = [];
  if (flags.all) refs.push(...(refsUnder(exec, cwd, ["refs/heads"]) ?? []));
  if (flags.tags || config(exec, cwd, "push.followTags") === "true") refs.push(...(refsUnder(exec, cwd, ["refs/tags"]) ?? []));
  for (const spec of refspecs) {
    const source = spec.replace(/^\+/, "").split(":")[0];
    if (source !== "") refs.push(source);
  }
  if (refspecs.length === 0 && !flags.all && !flags.tags) refs.push("HEAD");
  return refs;
}

export function revListArgs({ target, tips, mirror = false }) {
  if (target.kind === "named") return ["rev-list", "--parents", ...tips, "--not", `--remotes=${target.name}`];
  if (target.kind === "url") return ["rev-list", "--parents", ...tips];
  return mirror ? ["rev-list", "--parents", ...tips, "--not", "--remotes"] : ["rev-list", "--parents", "--branches", "--tags", "--not", "--remotes"];
}

export function listRange({ exec, cwd, target, tips, mirror }) {
  const found = git(exec, cwd, revListArgs({ target, tips, mirror }));
  if (found.status !== 0) return { ok: false, commits: [] };
  const commits = lines(found.stdout).map((row) => {
    const [id, ...parents] = row.split(" ");
    return { id, parents };
  });
  const shallowPath = git(exec, cwd, ["rev-parse", "--git-path", "shallow"]).stdout.trim();
  let boundary = new Set();
  try {
    boundary = new Set(lines(readFileSync(shallowPath.startsWith("/") ? shallowPath : `${cwd}/${shallowPath}`, "utf8")));
  } catch {
    boundary = new Set();
  }
  return { ok: true, commits, shallow: commits.some((commit) => boundary.has(commit.id)) };
}

export function resolvePush({ exec, cwd, words }) {
  const parsed = parsePush(words);
  const target = resolveTarget(exec, cwd, parsed.remoteArg);
  const refs = pushedRefs(exec, cwd, parsed);
  if (refs === null) return { ok: false, problem: "refs" };
  const tips = [];
  for (const ref of refs) {
    const found = git(exec, cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    if (found.status !== 0) return { ok: false, problem: `ref ${ref}` };
    tips.push(found.stdout.trim());
  }
  const tracking = target.kind === "named" ? refsUnder(exec, cwd, [`refs/remotes/${target.name}`]) : [];
  const trackingTips = [];
  for (const ref of tracking ?? []) trackingTips.push(git(exec, cwd, ["rev-parse", "--verify", "--quiet", ref]).stdout.trim());
  const range = listRange({ exec, cwd, target, tips: sorted(tips), mirror: parsed.flags.mirror });
  return {
    ok: range.ok,
    problem: range.ok ? null : "range",
    parsed,
    target,
    tips: sorted(tips),
    trackingTips: sorted(trackingTips.filter((tip) => tip !== "")),
    remote: target.name ?? "(url)",
    urlIdentity: urlIdentity(target.url ?? ""),
    commits: range.commits,
    shallow: range.shallow === true,
  };
}

export function recurseMode(exec, cwd, parsed) {
  const general = config(exec, cwd, "submodule.recurse");
  return parsed.flags.recurse ?? config(exec, cwd, "push.recurseSubmodules") ?? (general === "true" ? "on-demand" : null) ?? "no";
}

export function changesGitlink(exec, cwd, commits) {
  return commits.some((commit) => /^:\d{6} 160000|^:160000 /m.test(git(exec, cwd, ["diff-tree", "-r", "--raw", "--root", "-m", "--no-renames", commit.id]).stdout));
}

const LINKED_WORKTREE = /[\\/]\.git[\\/]worktrees[\\/]/;

function gitdirOf(dir, ctx) {
  try {
    return ctx.stat(join(dir, ".git")).isDirectory() ? "" : (String(ctx.read(join(dir, ".git"))).match(/^gitdir:\s*(.+)$/m)?.[1] ?? "");
  } catch {
    return null;
  }
}

export function checkoutRoots(ctx) {
  for (let dir = ctx.cwd; ; dir = dirname(dir)) {
    const link = gitdirOf(dir, ctx);
    const marker = link === null ? -1 : link.search(LINKED_WORKTREE);
    if (link !== null) return marker > 0 ? [dir, link.slice(0, marker)] : [dir];
    if (dirname(dir) === dir) return [ctx.cwd];
  }
}
