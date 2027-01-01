import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { userInfo } from "node:os";
import { join, resolve, sep } from "node:path";
import { parseRemote } from "../identity.mjs";
import { UPSTREAM_ALIASES, UPSTREAM_TARGET } from "../ports.mjs";

export const MIN_TOKEN = 6;
export const PRIVATE_KINDS = Object.freeze(["home-path", "user-name", "git-setting", "owner", "repository", "login", "team", "host", "tracker", "config-key", "work-key"]);

const WHAT = Object.freeze({
  "home-path": "the path of your home folder",
  "user-name": "your user name",
  "git-setting": "a name or an address from your git settings",
  owner: "the name of an owner of one of your repositories",
  repository: "the name of one of your repositories",
  login: "a login from your Calmer settings",
  team: "a team name from your Calmer settings",
  host: "the address of a code service that only you use",
  tracker: "your tracker hint",
  "config-key": "a name from your Calmer settings",
  "work-key": "a task key from your own work",
});
const WHERE = Object.freeze({ diff: "The diff", "commit message": "A commit message", "branch name": "The branch name", text: "The text" });
const CLOSING = "Take it out, then try again.";
const IDENTITY_DEPTH = Object.freeze({ repos: 3, orgs: 2, clones: 3, worktrees: 3, leases: 3 });
const GIT_NAMES = Object.freeze(["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "XDG_CONFIG_HOME"]);
const GIT_INDEXED = /^GIT_CONFIG_(?:KEY|VALUE)_\d+$/;
const GIT_KEYS = Object.freeze(["user.name", "user.email"]);
const WORD = "[\\p{L}\\p{N}]";
const LETTER = "\\p{L}";
const RENAMED_FROM = Object.freeze(UPSTREAM_ALIASES.map((alias) => alias.split("/").at(-1)));
const STARTS_WORD = new RegExp(`^${WORD}`, "u");
const ENDS_WORD = new RegExp(`${WORD}$`, "u");
const JOINER = "[-_.]";
const URL_IN_TEXT = /https?:\/\/[^\s"'<>)\]]+/g;
const UNREADABLE = "calmer: a settings file in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor";
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const absent = (error) => ["ENOENT", "ENOTDIR"].includes(error.code);

export function accountOf() {
  const { homedir, username } = userInfo();
  return { home: homedir, user: username };
}

export function gitEnvOverlay(env, accountHome) {
  const overlay = { HOME: accountHome };
  for (const name of [...GIT_NAMES, ...Object.keys(env ?? {}).filter((name) => GIT_INDEXED.test(name))]) overlay[name] = undefined;
  return overlay;
}

const DASHES = /[\u2010-\u2015\u2212\u058A\u05BE\u1806\u2E3A\u301C\u30A0\uFE31\uFE32\uFE58\uFE63\uFF0D]/gu;
const LOW_LINES = /[\u203F\u2040\u2054\uFE33\uFE4D\uFF3F]/gu;
const DOTS = /[\u2024\u3002\uFF0E]/gu;
const SLASHES = /[\u2044\u2215\u29F8\uFF0F]/gu;
const SLASH_FORMS = /(?:\\|\/|%2f|%5c)+/gi;

export const normalize = (text) =>
  String(text).normalize("NFKC").replace(/\p{Cf}/gu, "").replace(DASHES, "-").replace(LOW_LINES, "_").replace(DOTS, ".").replace(SLASHES, "/").replace(SLASH_FORMS, "/").replace(/\s+/g, " ").trim().toLowerCase();

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

const below = (path, root) => path === root || path.startsWith(root + sep);

function folders(path) {
  try {
    return readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    if (absent(error)) return [];
    throw new Error(UNREADABLE);
  }
}

const levelsBelow = (path, levels) => (levels === 0 ? [[]] : folders(path).flatMap((name) => levelsBelow(join(path, name), levels - 1).map((rest) => [name, ...rest])));

function settingsOf(path) {
  try {
    const document = JSON.parse(readFileSync(path, "utf8"));
    return isObject(document?.set) ? document.set : {};
  } catch (error) {
    if (error.code !== undefined && absent(error)) return {};
    throw new Error(UNREADABLE);
  }
}

function homeFacts(home) {
  const facts = { settings: [settingsOf(join(home, "config.json"))], identities: [], leaseKeys: [] };
  for (const [root, depth] of Object.entries(IDENTITY_DEPTH)) {
    for (const host of folders(join(home, root))) {
      for (const names of levelsBelow(join(home, root, host), host === "local" ? 1 : depth - 1)) {
        const [owner, repo] = host === "local" ? [null, names[0]] : root === "orgs" ? [names[0], null] : names;
        facts.identities.push({ host, owner, repo });
        if (root === "repos" || root === "orgs") facts.settings.push(settingsOf(join(home, root, host, ...names, "config.json")));
        if (root === "leases") facts.leaseKeys.push(...folders(join(home, root, host, ...names)).map((key) => ({ host, owner, repo, key })));
      }
    }
  }
  return facts;
}

function gitValues(ports, root) {
  const env = gitEnvOverlay(ports.env, ports.who.home);
  return GIT_KEYS.flatMap((key) => {
    const result = ports.exec.run("git", ["-C", root ?? ports.who.home, "config", "--includes", "--get-all", key], { env });
    if (result.error === null && result.status === 1 && result.stdout === "") return [];
    if (result.error !== null || result.status !== 0) throw new Error(`calmer: git could not read ${key}, so the private-strings check cannot run`);
    return result.stdout.split("\n");
  });
}

function sessionRepository(ports) {
  if (ports.sessionRoot === null || ports.sessionRoot === undefined) return null;
  const result = ports.exec.run("git", ["-C", ports.sessionRoot, "rev-parse", "--git-common-dir"], { env: gitEnvOverlay(ports.env, ports.who.home) });
  if (result.error !== null || result.status !== 0) return ports.sessionRoot;
  return below(real(resolve(ports.sessionRoot, result.stdout.trim())), real(join(ports.home, "clones"))) ? null : ports.sessionRoot;
}

function reviewerEntries(settings) {
  const reviewers = isObject(settings["review.reviewers"]) ? settings["review.reviewers"] : {};
  return Object.entries(reviewers).flatMap(([name, reviewer]) => {
    const found = [{ kind: "config-key", value: name }];
    if (typeof reviewer?.who === "string" && reviewer.kind === "human") found.push({ kind: "login", value: reviewer.who });
    if (typeof reviewer?.who === "string" && reviewer.kind === "team") found.push({ kind: "team", value: reviewer.who });
    return found;
  });
}

function trackerEntries(settings) {
  const hint = settings["tracker.hint"];
  if (typeof hint !== "string") return [];
  return [{ kind: "tracker", value: hint }, ...(hint.match(URL_IN_TEXT) ?? []).map((value) => ({ kind: "tracker", value, exact: true }))];
}

function candidates(ports, upstreams) {
  const facts = homeFacts(ports.home);
  const found = [{ kind: "user-name", value: ports.who.user }];
  for (const path of [ports.who.home, ports.home]) found.push({ kind: "home-path", value: path, exact: true }, { kind: "home-path", value: real(path), exact: true });
  found.push(...gitValues(ports, sessionRepository(ports)).map((value) => ({ kind: "git-setting", value })));
  for (const { host, owner, repo } of facts.identities) {
    if (host !== "local") found.push({ kind: "host", value: host, exact: true });
    if (owner !== null) found.push({ kind: "owner", value: owner });
    if (repo !== null) found.push({ kind: "repository", value: repo });
    if (owner !== null && repo !== null) found.push({ kind: "repository", value: `${owner}/${repo}`, exact: true });
  }
  for (const settings of facts.settings) {
    found.push(...reviewerEntries(settings), ...trackerEntries(settings));
    for (const host of Array.isArray(settings["provider.github.hosts"]) ? settings["provider.github.hosts"] : []) found.push({ kind: "host", value: String(host), exact: true });
  }
  for (const { host, owner, repo, key } of facts.leaseKeys) {
    const ownKey = upstreams.some((own) => host === own.host && owner === own.owner && repo === own.repo);
    if (!ownKey && !/^\d+$/.test(key)) found.push({ kind: "work-key", value: key });
  }
  return found;
}

function sourcesOf(ports) {
  const upstream = ports.upstream ?? parseRemote(`https://${UPSTREAM_TARGET}`);
  const upstreams = [upstream, ...UPSTREAM_ALIASES.map((alias) => parseRemote(`https://${alias}`))];
  const left = new Set([upstream.host, upstream.owner, upstream.repo, `${upstream.owner}/${upstream.repo}`, ...RENAMED_FROM, ...RENAMED_FROM.map((name) => `${upstream.owner}/${name}`)].map(normalize));
  const sources = new Map(PRIVATE_KINDS.map((kind) => [kind, { exact: new Set(), loose: new Set() }]));
  for (const { kind, value, exact } of candidates(ports, upstreams)) {
    const text = normalize(value);
    if (text === "" || text === "/" || left.has(text) || (exact !== true && text.length < MIN_TOKEN)) continue;
    sources.get(kind)[exact === true ? "exact" : "loose"].add(text);
  }
  return sources;
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const alternative = (value, word = WORD) => `${STARTS_WORD.test(value) ? `(?<!${word})` : ""}${escaped(value)}${ENDS_WORD.test(value) ? `(?!${word})` : ""}`;
const wholeName = (value) => `${STARTS_WORD.test(value) ? `(?<!${WORD})(?<!${WORD}${JOINER})` : ""}${escaped(value)}${ENDS_WORD.test(value) ? `(?!${WORD})(?!${JOINER}${WORD})` : ""}`;
const matcherOf = (values, word) => (values.size === 0 ? null : new RegExp([...values].map((value) => alternative(value, word)).join("|"), "u"));

function publicRemover(values) {
  if (values.length === 0) return (text) => text;
  const pattern = new RegExp([...values].sort((a, b) => b.length - a.length).map(wholeName).join("|"), "gu");
  return (text) => text.replace(pattern, " ");
}

export function checkPrivateStrings(ports, parts) {
  const full = { ...ports, who: ports.who ?? accountOf() };
  const matchers = [...sourcesOf(full)].map(([kind, { exact, loose }]) => ({ kind, exact: matcherOf(exact), loose: matcherOf(loose, LETTER) }));
  const withoutPublic = publicRemover((ports.public ?? []).map(normalize).filter((value) => value !== ""));
  const hits = [];
  for (const { place, text } of parts) {
    const whole = normalize(text);
    const rest = withoutPublic(whole);
    for (const { kind, exact, loose } of matchers) if (exact?.test(whole) === true || loose?.test(rest) === true) hits.push({ kind, place });
  }
  return { ok: hits.length === 0, hits, lines: hits.map(({ kind, place }) => `${WHERE[place]} holds ${WHAT[kind]}.`) };
}

export const privateStringsReason = (result) => (result.ok ? "" : [...result.lines, CLOSING].join(" "));
