import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { homeTree, stateFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";

const HOME_FILES = new Set(["config", "secretsKey", "secretsAllow"]);
const HOME_DIRECTORIES = new Set(["profiles", "orgs", "repos", "clones", "contrib", "leases", "worktrees", "state", "drift", "previews"]);
const REPO_ALLOWED = Object.freeze([/^\.git\/worktrees(\/|$)/, /^\.git\/refs\/calmer(\/|$)/, /^\.git\/objects(\/|$)/]);
const TEMPLATE_DIRECTORIES = /^\.github(\/ISSUE_TEMPLATE)?$/;
const TEMPLATE_FILES = /^\.github\/ISSUE_TEMPLATE\/[^/]+$/;
const CONFIG_ALLOWED = Object.freeze([/^\[worktree( "[^"]*")?\]/, /^\[extensions\]$/, /^\[extensions\] worktreeConfig\s*=/i, /^\[core\] repositoryformatversion = [01]$/]);
const CALMER = /calmer/i;
const templateAllowed = (path, fingerprint) => TEMPLATE_DIRECTORIES.test(path) || (TEMPLATE_FILES.test(path) && fingerprint !== "d");

export function homeAllowlist(home, tree = homeTree(home)) {
  return Object.entries(tree).map(([key, path]) => {
    if (!HOME_FILES.has(key) && !HOME_DIRECTORIES.has(key)) throw new Error(`footprint: the home tree entry "${key}" is not in the allowlist; list it in footprint.mjs`);
    return { key, path: path.slice(home.length + 1), exact: HOME_FILES.has(key) };
  });
}

export const homeStateFiles = (home) => ["switch.json", "tool-paths", "node-path"].map((name) => stateFile(home, name).slice(home.length + 1));

function walk(root, prefix, found) {
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const path = prefix === "" ? name : `${prefix}/${name}`;
    const stat = lstatSync(join(root, path));
    if (stat.isDirectory()) {
      found.set(path, "d");
      walk(root, path, found);
    } else if (stat.isSymbolicLink()) found.set(path, `l:${readlinkSync(join(root, path))}`);
    else found.set(path, `f:${stat.mode & 0o777}:${createHash("sha1").update(readFileSync(join(root, path))).digest("hex")}`);
  }
}

export function snapshot(root) {
  const found = new Map();
  if (existsSync(root)) walk(root, "", found);
  return found;
}

export const changedPaths = (before, after) => [...new Set([...before.keys(), ...after.keys()])].sort().filter((path) => before.get(path) !== after.get(path));

export const captureRepo = (root) => ({ files: snapshot(root), config: existsSync(join(root, ".git", "config")) ? readFileSync(join(root, ".git", "config"), "utf8") : "" });

function configItems(text) {
  const items = new Set();
  let header = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("[")) {
      header = line;
      items.add(header);
    } else items.add(`${header} ${line}`);
  }
  return items;
}

function configProblems(before, after) {
  const left = configItems(before);
  const right = configItems(after);
  const changed = [...left].filter((item) => !right.has(item)).concat([...right].filter((item) => !left.has(item)));
  return changed.filter((item) => !CONFIG_ALLOWED.some((rule) => rule.test(item))).map((item) => `.git/config: ${item} is not a worktree entry`);
}

export function repoProblems(before, after, { templateConsent = false, ignore = [] } = {}) {
  const problems = [];
  for (const path of changedPaths(before.files, after.files)) {
    if (path === ".git/config") problems.push(...configProblems(before.config, after.config));
    else if (!REPO_ALLOWED.some((rule) => rule.test(path)) && !(templateConsent && templateAllowed(path, after.files.get(path))) && !ignore.some((rule) => rule.test(path))) problems.push(`${path}: outside the footprint allowlist`);
  }
  return problems;
}

export function homeProblems(home) {
  const allowed = homeAllowlist(home);
  return [...snapshot(home).keys()].filter((path) => !allowed.some((entry) => (entry.exact ? path === entry.path : path === entry.path || path.startsWith(`${entry.path}/`)))).map((path) => `${path}: outside the home tree allowlist`);
}

export function freshInstallProblems({ calmerHome, sentinel }) {
  return [[calmerHome, "the Calmer home"], [join(calmerHome, "state"), "its state folder"], [sentinel, "the sentinel"]]
    .filter(([path]) => existsSync(path))
    .map(([path, what]) => `${path}: ${what} exists after a hook call on a fresh account`);
}

export const parseLsRemote = (text) => text.split("\n").filter((line) => line.includes("\t")).map((line) => ({ sha: line.split("\t")[0], ref: line.split("\t")[1] }));

export function readOrigin(git, originPath) {
  const refs = parseLsRemote(git(["ls-remote", originPath]).stdout);
  const log = git(["--git-dir", originPath, "log", "--all", "--format=%B%x00"]);
  return { refs, commits: log.status === 0 ? log.stdout.split("\0").map((message) => message.trim()).filter((message) => message !== "") : [] };
}

export const originRefProblems = (refs) => refs.filter(({ ref }) => ref.startsWith("refs/calmer")).map(({ ref }) => `${ref}: a ref under refs/calmer reached the origin`);

function leaves(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => leaves(item, out));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((item) => leaves(item, out));
  return out;
}

const sentStrings = (entry) => leaves(entry.graphql === null || entry.graphql === undefined ? entry.body : entry.graphql.variables);

export function nameProblems({ refs = [], commits = [], requestLog = [], localOnly = [] }) {
  const hits = [
    ...refs.map(({ ref }) => ({ where: "ref", text: ref })),
    ...commits.map((text) => ({ where: "commit", text })),
    ...requestLog.flatMap((entry) => sentStrings(entry).map((text) => ({ where: `request #${entry.n}`, text }))),
  ];
  return hits.filter(({ text }) => CALMER.test(text) && !localOnly.includes(text)).map(({ where, text }) => `${where}: "${text.slice(0, 80)}" holds the name calmer`);
}

export function pushRefspecProblems(sources) {
  const problems = [];
  for (const { file, text } of sources) {
    text.split("\n").forEach((line, index) => {
      if ((/\bpush\b/.test(line) && /refs\/calmer/.test(line)) || /["'`]\+?refs\/calmer\/[^"'`]*:/.test(line)) problems.push(`${file}:${index + 1}: a push refspec names refs/calmer`);
    });
  }
  return problems;
}
