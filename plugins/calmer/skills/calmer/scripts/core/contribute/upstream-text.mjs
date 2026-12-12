import { canonicalHost, decodedSegments } from "../identity.mjs";
import { UPSTREAM_ALIASES, UPSTREAM_TARGET } from "../ports.mjs";

const SENDERS = new Set(["gh", "curl", "wget", "mcp"]);
const SLUG = /^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)$/;
const URL_ADDRESS = /^https?:\/\/([^/\s?#]+)([^?#\s]*)/i;
const HOST_SLUG = /^([^/\s]+)\/([^/\s]+)\/([^/\s]+)$/;
const GITHUB_HOST = "github.com";
const slugPart = (identity) => identity.split("/").slice(1).join("/").toLowerCase();
const CURRENT_SLUG = slugPart(UPSTREAM_TARGET);
const FORMER_SLUGS = UPSTREAM_ALIASES.map(slugPart);
const REST_PATH = /^\/?repos\/([^/\s]+)\/([^/\s?#]+)/;
const NODE_PATH = /^\/?repositories\/[^/\s]+/;
const REPO_FLAG = /^(?:-R|--repo)(?:=(.*))?$|^-R(.+)$/;
const REPO_ASSIGNMENT = /^GH_REPO=(.*)$/;

function slugOf(owner, repo) {
  const candidate = `${owner}/${repo.replace(/\.git$/i, "")}`;
  if (!SLUG.test(candidate)) return null;
  const slug = candidate.toLowerCase();
  return FORMER_SLUGS.includes(slug) ? CURRENT_SLUG : slug;
}

export function repoFlagValue(words, index) {
  const flag = REPO_FLAG.exec(words[index]);
  return flag === null ? null : (flag[1] ?? flag[2] ?? words[index + 1] ?? "");
}

const isGithubUrl = (text) => canonicalHost(URL_ADDRESS.exec(text)?.[1]) === GITHUB_HOST;

function urlSlug(text) {
  const found = URL_ADDRESS.exec(text);
  const segments = found !== null && isGithubUrl(text) ? decodedSegments(found[2]) : null;
  if (segments === null) return null;
  const named = segments[0] === "repos" ? segments.slice(1) : /^(?:[^@]*@)?api\./i.test(found[1]) ? [] : segments;
  const slug = named.length >= 2 ? slugOf(named[0], named[1]) : null;
  return /[@:]/.test(found[1]) && slug !== CURRENT_SLUG ? null : slug;
}

function hostSlug(text) {
  const found = HOST_SLUG.exec(text);
  return found !== null && canonicalHost(found[1]) === GITHUB_HOST ? slugOf(found[2], found[3]) : null;
}

function slugFromText(text, bare) {
  const direct = bare ? SLUG.exec(text) : null;
  if (direct !== null) return slugOf(direct[1], direct[2]);
  const found = REST_PATH.exec(text);
  return urlSlug(text) ?? (bare ? hostSlug(text) : null) ?? (found === null ? null : slugOf(found[1], found[2]));
}

const FIRST_ARGUMENT_AT = 3;

const isGhCommand = (words) => words[0] === "gh" && words[1] !== "api";

const readsBareSlug = (words) => !(words[0] === "curl" || words[0] === "wget" || (words[0] === "gh" && words[1] === "api"));

const isAddressShaped = (word) => isGithubUrl(word) || REST_PATH.test(word) || NODE_PATH.test(word);

function targetOf(word, bare) {
  const slug = slugFromText(word, bare);
  if (slug !== null) return slug;
  return isAddressShaped(word) ? null : undefined;
}

const valueTarget = (value) => targetOf(value, true);

function wordTarget(words, index) {
  if (!isGhCommand(words)) return targetOf(words[index], readsBareSlug(words));
  return index === FIRST_ARGUMENT_AT ? targetOf(words[index], words[1] === "repo") : undefined;
}

function namedTargets(words, env) {
  const found = [];
  for (let index = 1; index < words.length; index += 1) {
    const flagged = repoFlagValue(words, index);
    const assigned = REPO_ASSIGNMENT.exec(words[index])?.[1];
    const target = flagged !== null || assigned !== undefined ? valueTarget(flagged ?? assigned) : wordTarget(words, index);
    if (target !== undefined) found.push(target);
  }
  const fromEnv = typeof env?.GH_REPO === "string" ? slugFromText(env.GH_REPO, true) : null;
  return [...new Set(fromEnv === null ? found : [...found, fromEnv])];
}

export function looseSlugsOf({ words }) {
  if (!isGhCommand(words)) return [];
  const slugs = words.slice(1).map((word) => slugFromText(word, true)).filter((slug) => slug !== null);
  return [...new Set(slugs)];
}

function mcpTarget(call) {
  const { owner, repo } = call?.input ?? {};
  if (typeof owner !== "string" || typeof repo !== "string") return [];
  const slug = slugOf(owner, repo);
  return slug === null ? [] : [slug];
}

const isApiCall = (words) => (words[0] === "gh" && words[1] === "api") || words[0] === "curl" || words[0] === "wget" || words[0] === "mcp";

export function targetsOf({ words, env, call }) {
  const named = words[0] === "mcp" ? mcpTarget(call) : namedTargets(words, env);
  return named.length === 0 && isApiCall(words) ? [null] : named;
}

export function createUpstreamTextCheck({ hasRecord, judge, upstreamSlug, cwdSlug }) {
  const upstream = upstreamSlug.toLowerCase();
  return async ({ text, words, env, call }) => {
    if (!SENDERS.has(words[0]) || !hasRecord()) return null;
    const named = targetsOf({ words, env, call });
    const slugs = [...(named.length > 0 ? named : [cwdSlug({ words, env })]), ...looseSlugsOf({ words })];
    const aimedAtUpstream = slugs.some((slug) => slug === null || slug === undefined || slug === upstream);
    if (!aimedAtUpstream) return null;
    const reason = await judge(text);
    return reason === null ? null : { denied: true, reason };
  };
}
