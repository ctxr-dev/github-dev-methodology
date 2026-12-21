import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { tokenClassOf } from "../../core/init/token-line.mjs";
import { FULL_SHA } from "../../core/merge/judge.mjs";
import { UPSTREAM_TARGET } from "../../core/ports.mjs";
import { RequestFailed } from "../../core/request/errors.mjs";
import { mapEnum } from "./change-host.mjs";

const DOCUMENTS = new URL("../../../assets/documents/contribute-fix-back/", import.meta.url);
const [HOST, OWNER, REPO] = UPSTREAM_TARGET.split("/");
const UPSTREAM = `${OWNER}/${REPO}`;
const WEB = `https://${HOST}`;
const REMOTE = "fork";
const READY_ATTEMPTS = 12;
const READY_DELAY_MS = 5000;
const GIT_TIMEOUT_MS = 120_000;
const TOKEN_TIMEOUT_MS = 10_000;
const TOKEN_PREFIX_LENGTH = 12;
const ADDRESS_LIMIT = 6000;
const TERM_LIMIT = 80;
const QUERY_LIMIT = 256;
const PHRASE_UNSAFE = /[^\p{L}\p{N}\s._/#-]/gu;
const LIST_LIMIT = 100;
const TOKEN_KINDS = Object.freeze({ fine: "fine-grained", classic: "classic", unknown: "unknown" });
const BRANCH_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const PORCELAIN_ROW = /^[ +\-*=!]\t/;
const NOT_ACCESSIBLE = /resource not accessible/i;
const BEHIND = /non-fast-forward|fetch first/i;

export class UpstreamRefused extends Error {
  constructor(reason, message) {
    super(`calmer: ${message}`);
    this.name = "UpstreamRefused";
    this.code = "upstream_refused";
    this.reason = reason;
  }
}

const document = (name) => readFileSync(new URL(`${name}.graphql`, DOCUMENTS), "utf8");
const encoded = encodeURIComponent;
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
const firstLine = (value) => oneLine(String(value ?? "").split("\n").find((row) => row.trim() !== ""));
const normal = (value) => String(value ?? "").replace(/\r\n/g, "\n").trim();
const shellQuoted = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;
const pathOf = (branch) => branch.split("/").map(encoded).join("/");
const isStatus = (error, status) => error instanceof RequestFailed && error.status === status;
const isHidden = (error) => isStatus(error, 403) && error.verdict === "forbidden" && NOT_ACCESSIBLE.test(error.message);
const permissionOf = (word) => (word === null || word === undefined ? "read" : mapEnum("RepositoryPermission", word));
const stateOf = (item) => (item.merged === true || item.merged_at || item.pull_request?.merged_at ? "merged" : item.state === "open" ? "open" : "closed");
const plainBranch = (name) => typeof name === "string" && BRANCH_NAME.test(name) && !name.includes("..") && !name.includes("//") && !/(?:\/|\.lock|\.)$/.test(name);

function typed(valid, message) {
  if (!valid) throw new TypeError(`calmer: ${message}`);
}

function textArguments({ title, body, branch, onPosted }, what) {
  typed(typeof title === "string" && title.trim() !== "", `${what} needs a title`);
  typed(typeof body === "string", `${what} needs a body that is a string`);
  typed(onPosted === undefined || typeof onPosted === "function", "onPosted is a function");
  if (branch !== undefined) typed(plainBranch(branch), `${what} needs a plain branch name`);
}

function forkVerdict(body) {
  if (body === null) return { state: "missing", reason: null };
  if (body.fork !== true) return { state: "refused", reason: "name_taken" };
  return String(body.parent?.full_name).toLowerCase() === UPSTREAM.toLowerCase() ? { state: "ready", reason: null } : { state: "refused", reason: "parent" };
}

function forkRefusal(reason, slug) {
  if (reason === "name_taken") return new UpstreamRefused("fork_name_taken", `${slug} exists and is not a fork of ${UPSTREAM}, so nothing is forked or pushed`);
  return new UpstreamRefused("fork_parent", `${slug} is a fork of another repository, not of ${UPSTREAM}, so nothing is pushed`);
}

function compareAddress({ login, base, branch, title, body }) {
  const short = `${WEB}/${UPSTREAM}/compare/${pathOf(base)}...${login}:${pathOf(branch)}?expand=1&title=${encoded(title)}`;
  const full = `${short}&body=${encoded(body)}`;
  return full.length <= ADDRESS_LIMIT ? { kind: "handoff", url: full, bodyInUrl: true } : { kind: "handoff", url: short, bodyInUrl: false };
}

const phrase = (term) => `"${String(term).replace(PHRASE_UNSAFE, " ").replace(/\s+/g, " ").trim().slice(0, TERM_LIMIT).trim()}"`;

function queryOf(kind, terms) {
  typed(kind === "issue" || kind === "pull", "a search is for an issue or a pull request");
  const words = (Array.isArray(terms) ? terms : []).map(phrase).filter((word) => word !== '""');
  typed(words.length > 0, "a search needs at least one term");
  const head = `repo:${UPSTREAM} is:${kind === "pull" ? "pr" : "issue"}`;
  return words.reduce((query, word) => (query.length + 1 + word.length <= QUERY_LIMIT ? `${query} ${word}` : query), head);
}

export function createGithubUpstream({ transport, exec, target = UPSTREAM_TARGET, sleep = defaultSleep, readyAttempts = READY_ATTEMPTS, readyDelayMs = READY_DELAY_MS }) {
  if (target !== UPSTREAM_TARGET) throw new Error(`calmer: the GitHub upstream serves ${UPSTREAM_TARGET} only`);
  if (!transport || !exec) throw new Error("calmer: the GitHub upstream needs a transport and an exec from the composition root");
  let known = null;

  async function readRepo(slug) {
    try {
      return (await transport.rest("GET", `repos/${slug}`)).body;
    } catch (error) {
      if (isStatus(error, 404)) return null;
      throw error;
    }
  }

  async function identity() {
    const { body } = await transport.graphql(document("ct-viewer"), { owner: OWNER, name: REPO });
    const { viewer, repository } = body.data;
    known = viewer.login;
    return { login: viewer.login, databaseId: viewer.databaseId, permission: permissionOf(repository?.viewerPermission) };
  }

  const loginOf = async () => known ?? (await identity()).login;

  function tokenKind() {
    try {
      const found = exec.run("gh", ["auth", "token"], { timeout: TOKEN_TIMEOUT_MS, env: { GH_HOST: HOST } });
      return TOKEN_KINDS[tokenClassOf(found.status === 0 ? String(found.stdout).trim().slice(0, TOKEN_PREFIX_LENGTH) : "")];
    } catch {
      return TOKEN_KINDS.unknown;
    }
  }

  async function readyFork(login) {
    const slug = `${login}/${REPO}`;
    for (let attempt = 1; ; attempt += 1) {
      const body = await readRepo(slug);
      if (body !== null) {
        const { state, reason } = forkVerdict(body);
        if (state !== "ready") throw forkRefusal(reason, slug);
        if (typeof body.default_branch !== "string" || body.default_branch === "") throw new UpstreamRefused("fork_not_ready", `the fork ${slug} does not name its default branch, so nothing is pushed`);
        return { slug, defaultBranch: body.default_branch };
      }
      if (attempt >= readyAttempts) throw new UpstreamRefused("fork_not_ready", `the fork ${slug} cannot be read yet: try again in a minute`);
      await sleep(readyDelayMs);
    }
  }

  async function postFork() {
    try {
      await transport.rest("POST", `repos/${UPSTREAM}/forks`, { body: { default_branch_only: true } });
      return true;
    } catch (error) {
      if (isStatus(error, 422)) return false;
      if (isStatus(error, 403) && error.verdict === "forbidden") throw new UpstreamRefused("forking_blocked", `GitHub does not let this account fork ${UPSTREAM}: ${oneLine(error.message)}`);
      throw error;
    }
  }

  const git = (dir, args, options = {}) => exec.run("git", ["-C", dir, ...args], { timeout: GIT_TIMEOUT_MS, ...options });
  const pushFailed = (result) => new UpstreamRefused("push_failed", `git could not push: ${firstLine(result.stderr) || firstLine(result.stdout) || oneLine(result.error?.message) || "no answer"}`);
  const mismatch = (slug) => new UpstreamRefused("remote_mismatch", `the remote ${REMOTE} of this clone is not ${slug}, or has its own push address, so nothing is pushed`);

  function ensureRemote(dir, slug) {
    const url = `${WEB}/${slug}.git`;
    const urls = git(dir, ["config", "--local", "--get-all", `remote.${REMOTE}.url`]);
    if (urls.status === 0) {
      const lines = String(urls.stdout).split("\n").filter((row) => row !== "");
      if (lines.length !== 1 || lines[0] !== url) throw mismatch(slug);
    } else if (urls.status === 1) {
      const added = git(dir, ["remote", "add", REMOTE, url]);
      if (added.status !== 0) throw pushFailed(added);
    } else throw pushFailed(urls);
    const separate = git(dir, ["config", "--local", "--get-all", `remote.${REMOTE}.pushurl`]);
    if (separate.status === 0) throw mismatch(slug);
    if (separate.status !== 1) throw pushFailed(separate);
  }

  function pushOutcome(result) {
    const row = String(result.stdout).split("\n").find((line) => PORCELAIN_ROW.test(line));
    if (result.status === 0 && (row?.[0] === "*" || row?.[0] === " ")) return true;
    if (result.status === 0 && row?.[0] === "=") return false;
    if (row?.[0] === "!" && BEHIND.test(row)) throw new UpstreamRefused("push_rejected", "the branch at the fork holds commits that this one lacks, so nothing is pushed and nothing is forced");
    throw pushFailed(result);
  }

  async function viewer() {
    const who = await identity();
    const slug = `${who.login}/${REPO}`;
    return { login: who.login, noreply: `${who.databaseId}+${who.login}@users.noreply.github.com`, tokenKind: tokenKind(), permission: who.permission, fork: { ...forkVerdict(await readRepo(slug)), repo: slug } };
  }

  async function repoPolicy() {
    const { body } = await transport.graphql(document("ct-repo-policy"), { owner: OWNER, name: REPO });
    const repo = body.data.repository;
    const permission = permissionOf(repo.viewerPermission);
    const live = repo.isArchived !== true;
    const outsiderMayPull = repo.pullRequestCreationPolicy === "ALL" && repo.forkingAllowed === true;
    return {
      repo: repo.nameWithOwner, permission, archived: !live,
      pullRequests: live && repo.hasPullRequestsEnabled === true && (permission === "write" || outsiderMayPull) ? "open" : "closed",
      issues: live && repo.hasIssuesEnabled === true && repo.viewerCanCreateIssues === true ? "open" : "closed",
      defaultBranch: repo.defaultBranchRef?.name ?? null, baseTip: repo.defaultBranchRef?.target?.oid ?? null, latestRelease: repo.latestRelease?.tagName ?? null,
      reportUrl: `${WEB}/${UPSTREAM}/security/advisories/new`,
    };
  }

  async function fork() {
    const login = await loginOf();
    const slug = `${login}/${REPO}`;
    const present = await readRepo(slug);
    if (present !== null) {
      const { state, reason } = forkVerdict(present);
      if (state !== "ready") throw forkRefusal(reason, slug);
      return { repo: slug, url: `${WEB}/${slug}`, created: false };
    }
    const created = await postFork();
    await readyFork(login);
    return { repo: slug, url: `${WEB}/${slug}`, created };
  }

  async function push({ dir, branch, sha }) {
    typed(typeof dir === "string" && isAbsolute(dir), "a push needs the absolute folder of the clone");
    typed(plainBranch(branch), "a push needs a plain branch name");
    typed(FULL_SHA.test(String(sha)), "a push needs the full sha of the commit");
    const { slug, defaultBranch } = await readyFork(await loginOf());
    if (branch === defaultBranch) throw new UpstreamRefused("push_default_branch", `${branch} is the default branch of ${slug}, which is never pushed`);
    ensureRemote(dir, slug);
    const helper = `!${shellQuoted(exec.binary("gh"))} auth git-credential`;
    const result = git(dir, ["-c", "credential.helper=", "-c", `credential.helper=${helper}`, "push", "--porcelain", REMOTE, `${sha}:refs/heads/${branch}`], { env: { GIT_TERMINAL_PROMPT: "0" } });
    return { repo: slug, branch, sha, pushed: pushOutcome(result) };
  }

  const pullResult = (item, created) => ({ kind: "pull", number: item.number, url: item.html_url, state: stateOf(item), draft: item.draft === true, created });
  const issueResult = (item, created) => ({ kind: "issue", number: item.number, url: item.html_url, state: stateOf(item), created });

  async function existingPull(login, branch) {
    const { body } = await transport.rest("GET", `repos/${UPSTREAM}/pulls?head=${encoded(`${login}:${branch}`)}&state=all&per_page=${LIST_LIMIT}`);
    return body.find((item) => item.state === "open") ?? body[0];
  }

  async function createPull(args) {
    textArguments(args, "a pull request");
    const { title, body, base, branch, draft, onPosted } = args;
    typed(typeof base === "string" && base !== "", "a pull request needs a base branch");
    typed(typeof draft === "boolean", "a pull request needs a draft flag that is true or false");
    typed(typeof branch === "string", "a pull request needs a plain branch name");
    const login = await loginOf();
    const handoff = () => compareAddress({ login, base, branch, title, body });
    if (tokenKind() === TOKEN_KINDS.fine) return handoff();
    const found = await existingPull(login, branch);
    if (found !== undefined) return pullResult(found, false);
    let posted;
    try {
      posted = await transport.rest("POST", `repos/${UPSTREAM}/pulls`, { body: { title, body, head: `${login}:${branch}`, base, draft, maintainer_can_modify: true } });
    } catch (error) {
      if (isHidden(error)) return handoff();
      throw error;
    }
    await onPosted?.({ number: posted.body.number, url: posted.body.html_url });
    return pullResult((await transport.rest("GET", `repos/${UPSTREAM}/pulls/${posted.body.number}`)).body, true);
  }

  async function createIssue(args) {
    textArguments(args, "an issue");
    const { title, body, since, onPosted } = args;
    typed(typeof since === "string" && !Number.isNaN(Date.parse(since)), "an issue needs the time of the first attempt as a timestamp");
    const login = await loginOf();
    const { body: listed } = await transport.rest("GET", `repos/${UPSTREAM}/issues?creator=${encoded(login)}&since=${encoded(since)}&state=all&per_page=${LIST_LIMIT}`);
    const same = listed.find((item) => item.pull_request === undefined && normal(item.title) === normal(title) && normal(item.body) === normal(body));
    if (same !== undefined) return issueResult(same, false);
    const posted = await transport.rest("POST", `repos/${UPSTREAM}/issues`, { body: { title, body } });
    await onPosted?.({ number: posted.body.number, url: posted.body.html_url });
    return issueResult((await transport.rest("GET", `repos/${UPSTREAM}/issues/${posted.body.number}`)).body, true);
  }

  async function search({ kind, terms, limit = 5 }) {
    const query = queryOf(kind, terms);
    typed(Number.isInteger(limit) && limit >= 1 && limit <= LIST_LIMIT, "a search limit is a whole number from 1 to 100");
    const { body } = await transport.rest("GET", `search/issues?q=${encoded(query)}&per_page=${limit}`, { resource: "search" });
    if (body.incomplete_results === true) throw new UpstreamRefused("search_incomplete", "GitHub says the search answer is incomplete, so it is not clean");
    return body.items.slice(0, limit).map((item) => ({ kind: item.pull_request === undefined ? "issue" : "pull", number: item.number, title: item.title, url: item.html_url, state: stateOf(item) }));
  }

  return Object.freeze({ target, viewer, repoPolicy, fork, push, createPull, createIssue, search });
}
