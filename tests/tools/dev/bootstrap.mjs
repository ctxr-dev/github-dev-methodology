import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PS_CANDIDATES, UNKNOWN_CLIENT, clientAncestor, findOnPath, firstRecordPs, isExecutable } from "../gate/client-ancestor.mjs";
import { guarded, runMain } from "../gate/cli.mjs";
import { EXIT, GateError } from "../gate/errors.mjs";
import { git } from "../gate/git.mjs";
import { accountHome, calmerHome, originIdentity, repoStateDir } from "../gate/state.mjs";
import { MIN_NODE, nodeAtLeast } from "../gate/verify.mjs";

export const DEV_COMMAND = "npm run dev:bootstrap";
const TOOLS = ["git", "gh"];
const DEV_TOOLS = ["openspec", "skills"];
const CONTRIBUTOR_TOOLS = ["openspec"];
const ASK_FIRST = "ask the user, and only after a yes run";
const USAGE = "usage: node tests/tools/dev/bootstrap.mjs [--check]";
const GH_BUFFER = 8 * 1024 * 1024;
const GH_TIMEOUT_MS = 30_000;
const NO_LOGIN = /no oauth token found/i;
const HTTP_STATUS = /^HTTP\/\S+\s+(\d{3})/m;
const RATE_LIMIT = /rate limit/i;
const TOKEN_CLASSES = [["github_pat_", "fine-grained"], ["ghp_", "classic"]];
const AGENT_LOGIN_VARIABLES = ["GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];
const REPO_LOCATION_VARIABLES = ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"];
const AGENT_SUBJECT = "the agent's gh";
const DEFAULT_SUBJECT = "gh without GH_CONFIG_DIR (the default settings folder and the keychain)";
const AGENT_LOGIN_STEP = "give the agent's gh its own settings folder that holds only the agent's fine-grained token, and set GH_CONFIG_DIR to that folder in the environment that starts the client";
const AGENT_CLASS_STEP = "replace it with the agent's fine-grained token in the gh settings folder that GH_CONFIG_DIR names, and leave GH_TOKEN and GITHUB_TOKEN unset";
const NO_ADMINISTRATION_STEP = "use a fine-grained token that has no Administration permission";
const RETRY_STEP = "check that the token is valid, lists this repository and can reach github.com, then run bootstrap:check again";
const DEFAULT_LOGIN_LIMIT = "Stated limit, not a refusal: an agent that unsets GH_CONFIG_DIR or reads the keychain reaches whatever login is there.";
const NO_LOGIN_FOUND = Object.freeze({ absent: true });

const asJson = (value) => `${JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`;

function refuse(reason) {
  throw new GateError(`dev:bootstrap refuses to run: ${reason}. Run it in your own terminal: ${DEV_COMMAND}`, EXIT.ownerOnly);
}

const refuseUnderClient = (client) => refuse(client === UNKNOWN_CLIENT ? "the process ancestry could not be read, so a client cannot be ruled out" : `it runs under ${client}`);

function writeNew(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function recordNodePath(path, execPath) {
  if (existsSync(path)) return "kept";
  writeNew(path, `${realpathSync(execPath)}\n`);
  return "wrote";
}

function recordToolPaths(path, found) {
  if (!existsSync(path)) {
    writeNew(path, asJson(found));
    return "wrote";
  }
  let current;
  try {
    current = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new GateError(`${path} is not valid JSON`);
  }
  const added = Object.keys(found).filter((key) => current[key] === undefined);
  if (added.length === 0) return "kept";
  writeFileSync(path, asJson({ ...found, ...current }));
  return `added ${added.join(", ")} to`;
}

export function bootstrapRecords({ env, ps, execPath = process.execPath }) {
  const found = { ps };
  const missing = [];
  for (const tool of TOOLS) {
    const path = findOnPath(tool, env.PATH ?? "");
    if (path === null) missing.push(tool);
    else found[tool] = path;
  }
  if (missing.length > 0) throw new GateError(`these tools are not on PATH: ${missing.join(", ")}`);
  const state = join(calmerHome(accountHome(env)), "state");
  const nodePath = join(state, "node-path");
  const toolPaths = join(state, "tool-paths");
  return [`${recordNodePath(nodePath, execPath)} ${nodePath}`, `${recordToolPaths(toolPaths, found)} ${toolPaths}`];
}

export const installCommand = (tool, dir) => (
  `mkdir -p ${dir} && cp tests/tools/${tool}/package.json tests/tools/${tool}/package-lock.json ${dir}/ && (cd ${dir} && npm ci --ignore-scripts)`
);

export function spawnGh(args, { env, cwd }) {
  const result = spawnSync("gh", args, { env, cwd, encoding: "utf8", maxBuffer: GH_BUFFER, timeout: GH_TIMEOUT_MS });
  if (result.status === null) return { status: null, stdout: "", stderr: result.error?.message ?? `gh ended on ${result.signal}` };
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function withoutAgentLogin(env) {
  const rest = { ...env };
  for (const name of AGENT_LOGIN_VARIABLES) delete rest[name];
  return rest;
}

const classOf = (token) => TOKEN_CLASSES.find(([prefix]) => token.startsWith(prefix))?.[1] ?? "login";
const firstLine = (text) => text.trim().split("\n")[0].slice(0, 200) || "no output";

const problemOf = ({ text, step }) => (step === undefined ? text : `${text}. Owner step: ${step}`);

function administrationFinding({ subject, slug, answer }) {
  const status = HTTP_STATUS.exec(answer.stdout)?.[1];
  const rateLimited = RATE_LIMIT.test(`${answer.stdout}\n${answer.stderr}`);
  const call = `the deploy keys list of ${slug}`;
  if (status === "403" && !rateLimited) return null;
  if (status?.startsWith("2")) {
    return { text: `${subject} holds a fine-grained token that is not refused ${call} (HTTP ${status}), so it has the Administration permission`, step: NO_ADMINISTRATION_STEP };
  }
  const seen = status === undefined ? "no HTTP status" : `HTTP ${status}${rateLimited ? " (rate limited)" : ""}`;
  return { text: `${subject} holds a fine-grained token that was not shown to lack the Administration permission: ${call} answered ${seen}, not a refusal (HTTP 403)`, step: RETRY_STEP };
}

function readFinding({ subject, env, classStep, cwd, gh, identity }) {
  const { host, owner, repo } = identity;
  const login = gh(["auth", "token", "--hostname", host], { env, cwd });
  if (login.status === 1 && NO_LOGIN.test(login.stderr)) return NO_LOGIN_FOUND;
  const token = login.status === 0 ? login.stdout.trim() : "";
  if (token === "") return { text: `${subject} could not be read: ${firstLine(login.stderr)}` };
  const kind = classOf(token);
  if (kind !== "fine-grained") return { text: `${subject} holds a ${kind} token, not a fine-grained one`, step: classStep };
  const answer = gh(["api", "-i", "--hostname", host, `repos/${owner}/${repo}/keys`], { env, cwd });
  return administrationFinding({ subject, slug: `${owner}/${repo}`, answer });
}

export function tokenProblems({ cwd, env, gh = spawnGh }) {
  const identity = originIdentity(cwd);
  const finding = readFinding({ subject: AGENT_SUBJECT, env, classStep: AGENT_CLASS_STEP, cwd, gh, identity });
  if (finding === null) return [];
  if (finding === NO_LOGIN_FOUND) return [`${AGENT_SUBJECT} has no login for ${identity.host}. Owner step: ${AGENT_LOGIN_STEP}`];
  return [problemOf(finding)];
}

export function defaultLoginNotice({ cwd, env, gh = spawnGh }) {
  const finding = readFinding({ subject: DEFAULT_SUBJECT, env: withoutAgentLogin(env), cwd, gh, identity: originIdentity(cwd) });
  if (finding === null || finding === NO_LOGIN_FOUND) return null;
  return `warning: ${finding.text}. ${DEFAULT_LOGIN_LIMIT}`;
}

function withoutRepoLocation(env) {
  const rest = { ...process.env, ...env };
  for (const name of REPO_LOCATION_VARIABLES) delete rest[name];
  return rest;
}

function inContributorClone(cwd, env) {
  const common = git(cwd, ["rev-parse", "--git-common-dir"], { allowFailure: true, env: withoutRepoLocation(env) }).stdout.trim();
  const clones = join(calmerHome(accountHome(env)), "clones");
  if (common === "" || !existsSync(clones)) return false;
  const below = relative(realpathSync(clones), realpathSync(resolve(cwd, common)));
  return below !== "" && below.split(sep)[0] !== ".." && !isAbsolute(below);
}

const lockOf = (cwd, tool) => join(cwd, "tests", "tools", tool, "package-lock.json");

function installedFromLock({ cwd, dir, tool }) {
  const installedLock = join(dir, "package-lock.json");
  return isExecutable(join(dir, "node_modules", ".bin", tool)) && existsSync(installedLock) && readFileSync(installedLock).equals(readFileSync(lockOf(cwd, tool)));
}

function toolProblems({ cwd, env, contributor }) {
  const tools = join(repoStateDir(cwd, accountHome(env)), "tools");
  const ask = contributor ? `${ASK_FIRST} ` : "";
  return (contributor ? CONTRIBUTOR_TOOLS : DEV_TOOLS)
    .filter((tool) => existsSync(lockOf(cwd, tool)))
    .filter((tool) => !installedFromLock({ cwd, dir: join(tools, tool), tool }))
    .map((tool) => `${tool} is not the copy installed from the lockfile: ${ask}${installCommand(tool, join(tools, tool))}`);
}

export function bootstrapProblems({ cwd, env = process.env, nodeVersion = process.versions.node, gh = spawnGh }) {
  const problems = [];
  const hooksPath = git(cwd, ["config", "--get", "core.hooksPath"], { allowFailure: true }).stdout.trim();
  if (hooksPath === "" || resolve(cwd, hooksPath) !== join(cwd, ".githooks")) problems.push("core.hooksPath is not .githooks: run npm install, which sets it");
  if (!isExecutable(join(cwd, ".githooks", "pre-push"))) problems.push(".githooks/pre-push is not executable");
  if (!nodeAtLeast(nodeVersion)) problems.push(`Node ${nodeVersion} is below ${MIN_NODE}`);
  const contributor = inContributorClone(cwd, env);
  problems.push(...toolProblems({ cwd, env, contributor }));
  if (!contributor) problems.push(...tokenProblems({ cwd, env, gh }));
  return problems;
}

export function bootstrapNotices({ cwd, env = process.env, gh = spawnGh }) {
  if (inContributorClone(cwd, env)) return [];
  const notice = defaultLoginNotice({ cwd, env, gh });
  return notice === null ? [] : [notice];
}

async function execute(argv, io, deps = {}) {
  if (argv.length === 1 && argv[0] === "--check") {
    const problems = bootstrapProblems({ cwd: io.cwd, env: io.env, nodeVersion: deps.nodeVersion, gh: deps.gh });
    for (const line of [...problems, ...bootstrapNotices({ cwd: io.cwd, env: io.env, gh: deps.gh })]) io.err(`${line}\n`);
    return problems.length === 0 ? EXIT.ok : EXIT.failed;
  }
  if (argv.length > 0) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const ps = "ps" in deps ? deps.ps : firstRecordPs();
  if (ps === null) throw new GateError(`ps was not found at ${PS_CANDIDATES.join(" or ")}: a client cannot be ruled out`);
  const client = (deps.ancestor ?? clientAncestor)({ ps });
  if (client !== null) refuseUnderClient(client);
  if (!(deps.stdinIsTTY ?? process.stdin.isTTY === true)) refuse("standard input is not a terminal");
  for (const line of bootstrapRecords({ env: io.env, ps })) io.out(`${line}\n`);
  return EXIT.ok;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
