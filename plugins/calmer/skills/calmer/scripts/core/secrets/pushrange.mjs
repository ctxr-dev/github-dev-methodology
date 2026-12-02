import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { urlIdentity } from "./scanrecord.mjs";

export const GIT_ENV = Object.freeze({ GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" });
const PIN_PREFIX = "refs/calmer/";
const BARE_URL = /^[a-z][a-z0-9+.-]*:\/\/|^[^\s/@]+@[^\s/:]+:|^\.{0,2}\//i;
const sorted = (list) => [...new Set(list)].sort();
const lines = (text) => String(text).split("\n").filter((line) => line !== "");

export const git = (exec, cwd, args, extra = {}) => exec.run("git", args, { cwd, env: GIT_ENV, ...extra });

function tagShorthand(specs) {
  const expanded = [];
  for (let at = 0; at < specs.length; at += 1) {
    if (specs[at] === "tag" && at + 1 < specs.length) {
      at += 1;
      expanded.push(`refs/tags/${specs[at]}`);
    } else expanded.push(specs[at]);
  }
  return expanded;
}

export function parsePush(words) {
  const at = words.indexOf("push");
  const operands = [];
  const flags = { mirror: false, all: false, tags: false, followTags: null, recurse: null };
  for (const word of words.slice(at + 1)) {
    if (word === "--mirror") flags.mirror = true;
    else if (word === "--all" || word === "--branches") flags.all = true;
    else if (word === "--tags") flags.tags = true;
    else if (word === "--follow-tags") flags.followTags = true;
    else if (word === "--no-follow-tags") flags.followTags = false;
    else if (word === "--no-recurse-submodules") flags.recurse = "no";
    else if (word.startsWith("--recurse-submodules")) flags.recurse = word.split("=")[1] ?? "check";
    else if (!word.startsWith("-")) operands.push(word);
  }
  return { remoteArg: operands[0] ?? null, refspecs: tagShorthand(operands.slice(1)), flags };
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

const followsTags = (exec, cwd, parsed) => parsed.flags.followTags ?? git(exec, cwd, ["config", "--type=bool", "--get", "push.followTags"]).stdout.trim() === "true";

function refsMatching(exec, cwd, pattern) {
  const all = refsUnder(exec, cwd, []);
  const at = pattern.indexOf("*");
  const head = pattern.slice(0, at);
  const tail = pattern.slice(at + 1);
  return all === null ? null : all.filter((ref) => ref.length >= head.length + tail.length && ref.startsWith(head) && ref.endsWith(tail));
}

export const TAG_CHAIN_CAP = 16;
const TAG_HEADER = /^object ([0-9a-f]{40,64})\ntype (\S+)\n/;
const OBJECT_ROW = /^(\S+) ([0-9a-f]{40,64})$/;

function tagChain(read, start) {
  const chain = [];
  for (let id = start; id !== null; ) {
    if (chain.length === TAG_CHAIN_CAP) return null;
    chain.push(id);
    const body = read(["cat-file", "tag", id]);
    const header = TAG_HEADER.exec(body.stdout);
    if (body.status !== 0 || header === null) return null;
    id = header[2] === "tag" ? header[1] : null;
  }
  return chain;
}

export function tagObjects(read, names) {
  if (names.length === 0) return [];
  const checked = read(["cat-file", "--batch-check=%(objecttype) %(objectname)"], { input: names.map((name) => `${name}\n`).join("") });
  const rows = String(checked.stdout).split("\n").slice(0, -1);
  if (checked.status !== 0 || rows.length !== names.length) return null;
  const found = new Set();
  for (const row of rows) {
    const object = OBJECT_ROW.exec(row);
    if (object === null) return null;
    if (object[1] !== "tag") continue;
    const chain = tagChain(read, object[2]);
    if (chain === null) return null;
    for (const id of chain) found.add(id);
  }
  return sorted([...found]);
}

function pushedRefs(exec, cwd, parsed) {
  const { flags, refspecs } = parsed;
  if (flags.mirror) return refsUnder(exec, cwd, []);
  const refs = [];
  if (flags.all) refs.push(...(refsUnder(exec, cwd, ["refs/heads"]) ?? []));
  if (flags.tags || followsTags(exec, cwd, parsed)) refs.push(...(refsUnder(exec, cwd, ["refs/tags"]) ?? []));
  for (const spec of refspecs) {
    const source = spec.replace(/^\+/, "").split(":")[0];
    const matched = source.includes("*") ? refsMatching(exec, cwd, source) : [source];
    if (matched === null) return null;
    refs.push(...matched.filter((ref) => ref !== ""));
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
  const tags = tagObjects((args, extra) => git(exec, cwd, args, extra), refs);
  if (tags === null) return { ok: false, problem: "tags" };
  const tracking = target.kind === "named" ? refsUnder(exec, cwd, [`refs/remotes/${target.name}`]) : [];
  const trackingTips = [];
  for (const ref of tracking ?? []) trackingTips.push(git(exec, cwd, ["rev-parse", "--verify", "--quiet", ref]).stdout.trim());
  const range = listRange({ exec, cwd, target, tips: sorted(tips), mirror: parsed.flags.mirror });
  return {
    ok: range.ok,
    problem: range.ok ? null : "range",
    parsed,
    target,
    tips: sorted([...tips, ...tags]),
    tags,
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
