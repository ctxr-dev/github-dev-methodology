import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { urlIdentity } from "./scanrecord.mjs";
import { gitLongOption } from "./option-names.mjs";

export const GIT_ENV = Object.freeze({ GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" });
const PIN_PREFIX = "refs/calmer/";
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

const BOOLEAN_NAMES = ["force", "force-if-includes", "dry-run", "quiet", "verbose", "delete", "set-upstream", "ipv4", "ipv6", "verify", "atomic", "prune", "porcelain", "thin", "progress", "signed", "force-with-lease"];
const KNOWN_LONG = new Set(BOOLEAN_NAMES.flatMap((name) => [`--${name}`, `--no-${name}`]));
const VALUE_LONG = new Set(["--push-option", "--receive-pack", "--exec"]);
const SHORT_FLAGS = new Set("nvqfdu46");
const SUBMODULE_MODES = new Set(["check", "on-demand", "only", "no"]);

function shortCluster(word, flags) {
  for (let at = 1; at < word.length; at += 1) {
    if (word[at] === "o") return at === word.length - 1 ? 1 : 0;
    if (!SHORT_FLAGS.has(word[at])) {
      flags.unknown ??= word;
      return 0;
    }
  }
  return 0;
}

export function parsePush(words) {
  const verbAt = words.findIndex((word) => word === "push" || word === "send-pack");
  const rest = words.slice(verbAt + 1);
  const operands = [];
  const flags = { mirror: false, all: false, tags: false, followTags: null, recurse: null, unknown: null };
  let repo = null;
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    const [name, ...tail] = word.split("=");
    const inline = tail.length === 0 ? null : tail.join("=");
    if (word === "--") {
      operands.push(...rest.slice(at + 1));
      break;
    }
    if (name === "--mirror") flags.mirror = true;
    else if (name === "--all" || name === "--branches") flags.all = true;
    else if (name === "--tags") flags.tags = true;
    else if (name === "--follow-tags") flags.followTags = true;
    else if (name === "--no-follow-tags") flags.followTags = false;
    else if (name === "--no-recurse-submodules") flags.recurse = "no";
    else if (name === "--recurse-submodules") flags.recurse = inline ?? (SUBMODULE_MODES.has(rest[at + 1]) ? rest[(at += 1)] : "check");
    else if (name === "--repo") repo = inline ?? rest[(at += 1)] ?? null;
    else if (VALUE_LONG.has(name)) at += inline === null ? 1 : 0;
    else if (/^-[^-]/.test(word)) at += shortCluster(word, flags);
    else if (word.startsWith("--")) flags.unknown ??= KNOWN_LONG.has(name) ? null : word;
    else operands.push(word);
  }
  const refspecs = tagShorthand(operands.slice(1));
  const matching = words[verbAt] === "send-pack" && refspecs.length === 0;
  return { remoteArg: operands[0] ?? repo, refspecs: matching ? [":"] : refspecs, flags };
}

const GIT_VALUE_OPTIONS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env", "--attr-source"]);
const SHORT_VALUE = /^-[a-zA-Z]*?([mF])(.*)$/s;
const LONG_VALUE = /^--([a-z][a-z-]*)(?:=(.*))?$/s;
const SOURCE_OF = Object.freeze({ message: "messages", file: "files" });

export function gitVerb(words) {
  for (let at = 1; at < words.length; at += 1) {
    if (GIT_VALUE_OPTIONS.has(words[at])) at += 1;
    else if (!words[at].startsWith("-")) return { verb: words[at], at };
  }
  return { verb: null, at: words.length };
}

function valueOption(word, verb) {
  const short = SHORT_VALUE.exec(word);
  if (short !== null) return { kind: short[1] === "m" ? "messages" : "files", inline: short[2] === "" ? null : short[2] };
  const long = LONG_VALUE.exec(word);
  const kind = long === null ? undefined : SOURCE_OF[Object.hasOwn(SOURCE_OF, long[1]) ? long[1] : gitLongOption(verb, long[1])];
  return kind === undefined ? null : { kind, inline: long[2] ?? null };
}

export function messageOperands(words, from, verb = null) {
  const found = { messages: [], files: [] };
  for (let at = from; at < words.length; at += 1) {
    const option = valueOption(words[at], verb);
    if (option === null) continue;
    const value = option.inline ?? words[(at += 1)];
    if (option.kind === "files") found.files.push(value ?? "-");
    else if (value !== undefined) found.messages.push(value);
  }
  return found;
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
  const remotes = lines(git(exec, cwd, ["remote"]).stdout);
  const branch = git(exec, cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]).stdout.trim();
  const name = remoteArg ?? config(exec, cwd, `branch.${branch}.pushRemote`) ?? config(exec, cwd, "remote.pushDefault") ?? config(exec, cwd, `branch.${branch}.remote`) ?? (remotes.includes("origin") ? "origin" : null);
  if (name === null) return { kind: "unknown", name: null, url: null };
  if (!remotes.includes(name)) return { kind: "url", name: null, url: name };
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

const configAll = (exec, cwd, key) => {
  const found = git(exec, cwd, ["config", "--get-all", key]);
  return found.status === 0 ? lines(found.stdout) : [];
};

const mirrors = (exec, cwd, name) => git(exec, cwd, ["config", "--type=bool", "--get", `remote.${name}.mirror`]).stdout.trim() === "true";

const MATCHING = /^\+?:$/;
const localBranches = (exec, cwd) => refsUnder(exec, cwd, ["refs/heads"]);

function sourcesOf(exec, cwd, specs) {
  const refs = [];
  for (const spec of specs) {
    const source = spec.replace(/^\+/, "").split(":")[0];
    let matched = [source];
    if (MATCHING.test(spec)) matched = localBranches(exec, cwd);
    else if (source.includes("*")) matched = refsMatching(exec, cwd, source);
    if (matched === null) return null;
    refs.push(...matched.filter((ref) => ref !== ""));
  }
  return refs;
}

function configuredRefs(exec, cwd, target) {
  const name = target.kind === "named" ? target.name : null;
  if (name !== null && mirrors(exec, cwd, name)) return refsUnder(exec, cwd, []);
  const specs = name === null ? [] : configAll(exec, cwd, `remote.${name}.push`);
  if (specs.length > 0) return sourcesOf(exec, cwd, specs);
  return config(exec, cwd, "push.default") === "matching" ? localBranches(exec, cwd) : ["HEAD"];
}

function pushedRefs(exec, cwd, parsed, target) {
  const { flags, refspecs } = parsed;
  if (flags.mirror) return refsUnder(exec, cwd, []);
  const refs = [];
  if (flags.all) refs.push(...(refsUnder(exec, cwd, ["refs/heads"]) ?? []));
  if (flags.tags || followsTags(exec, cwd, parsed)) refs.push(...(refsUnder(exec, cwd, ["refs/tags"]) ?? []));
  let listed = [];
  if (refspecs.length > 0) listed = sourcesOf(exec, cwd, refspecs);
  else if (!flags.all && !flags.tags) listed = configuredRefs(exec, cwd, target);
  return listed === null ? null : [...refs, ...listed];
}

export function revListArgs({ target, tips, mirror = false }) {
  if (target.kind === "named") return ["rev-list", "--parents", ...tips, "--not", `--remotes=${target.name}`];
  if (target.kind === "url") return ["rev-list", "--parents", ...tips];
  return mirror ? ["rev-list", "--parents", ...tips, "--not", "--remotes"] : ["rev-list", "--parents", ...tips, "--branches", "--tags", "--not", "--remotes"];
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
  if (parsed.flags.unknown !== null) return { ok: false, problem: `option ${parsed.flags.unknown}` };
  const target = resolveTarget(exec, cwd, parsed.remoteArg);
  const refs = pushedRefs(exec, cwd, parsed, target);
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
