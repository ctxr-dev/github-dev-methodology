const SENDERS = new Set(["gh", "curl", "wget", "mcp"]);
const SLUG = /^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)$/;
const WEB_URL = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s?#]+)/i;
const API_URL = /^https?:\/\/api\.github\.com\/repos\/([^/\s]+)\/([^/\s?#]+)/i;
const GITHUB_ADDRESS = /^https?:\/\/(?:api\.)?github\.com(?:[/:?#]|$)/i;
const REST_PATH = /^\/?repos\/([^/\s]+)\/([^/\s?#]+)/;
const REPO_FLAG = /^(?:-R|--repo)(?:=(.*))?$|^-R(.+)$/;
const REPO_ASSIGNMENT = /^GH_REPO=(.*)$/;

function slugOf(owner, repo) {
  const candidate = `${owner}/${repo.replace(/\.git$/i, "")}`;
  return SLUG.test(candidate) ? candidate.toLowerCase() : null;
}

export function repoFlagValue(words, index) {
  const flag = REPO_FLAG.exec(words[index]);
  return flag === null ? null : (flag[1] ?? flag[2] ?? words[index + 1] ?? "");
}

function slugFromText(text, bare) {
  const direct = bare ? SLUG.exec(text) : null;
  if (direct !== null) return slugOf(direct[1], direct[2]);
  const found = API_URL.exec(text) ?? WEB_URL.exec(text) ?? REST_PATH.exec(text);
  return found === null ? null : slugOf(found[1], found[2]);
}

const hasPositionalRepo = (words) => !(words[0] === "curl" || words[0] === "wget" || (words[0] === "gh" && words[1] === "api"));

function targetOf(word, bare) {
  const slug = slugFromText(word, bare);
  if (slug !== null) return slug;
  return GITHUB_ADDRESS.test(word) ? null : undefined;
}

function namedTargets(words, env) {
  const bare = hasPositionalRepo(words);
  const found = [];
  for (let index = 1; index < words.length; index += 1) {
    const flagged = repoFlagValue(words, index);
    const assigned = REPO_ASSIGNMENT.exec(words[index])?.[1];
    const target = flagged !== null || assigned !== undefined ? targetOf(flagged ?? assigned, true) : targetOf(words[index], bare);
    if (target !== undefined) found.push(target);
  }
  const fromEnv = typeof env?.GH_REPO === "string" ? slugFromText(env.GH_REPO, true) : null;
  return [...new Set(fromEnv === null ? found : [...found, fromEnv])];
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
    const slugs = named.length > 0 ? named : [cwdSlug({ words, env })];
    const aimedAtUpstream = slugs.some((slug) => slug === null || slug === undefined || slug === upstream);
    if (!aimedAtUpstream) return null;
    const reason = await judge(text);
    return reason === null ? null : { denied: true, reason };
  };
}
