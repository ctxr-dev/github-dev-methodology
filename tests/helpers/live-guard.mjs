import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseApiArgs } from "./fake-gh/args.mjs";
import { buildRequest } from "./fake-gh/request.mjs";

export const SANDBOX_REPO = "ctxr-dev/calmer-e2e-sandbox";
export const ABORT_EXIT = 98;
export const CONTROL_EXIT = 3;
export const FOREIGN_READ = Object.freeze(["api", "repos/octocat/hello-world"]);
const [SANDBOX_OWNER, SANDBOX_NAME] = SANDBOX_REPO.split("/");
const SANDBOX_LOWER = SANDBOX_REPO.toLowerCase();

export const DEFAULT_SHAPES = Object.freeze([
  { method: "GET", path: "rate_limit" },
  { method: "GET", path: "user" },
  { method: "GET", path: "repos/{repo}" },
  { method: "GET", path: "repos/{repo}/issues" },
  { method: "POST", path: "repos/{repo}/issues" },
  { method: "GET", path: "repos/{repo}/issues/{n}" },
  { method: "PATCH", path: "repos/{repo}/issues/{n}" },
  { method: "POST", path: "repos/{repo}/issues/{n}/comments" },
  { operation: "SandboxRepository", type: "query", roots: ["repository"], variables: { owner: SANDBOX_OWNER, name: SANDBOX_NAME } },
]);

export class GuardAbort extends Error {}

const abort = (reason) => {
  throw new GuardAbort(reason);
};

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME_SEGMENT = "(?:[a-z0-9._~-]|%[0-9a-f]{2})+";
const pathPattern = (template) => new RegExp(`^${template.split(/(\{repo\}|\{n\}|\{name\})/).map((part) => (part === "{repo}" ? escaped(SANDBOX_LOWER) : part === "{n}" ? "\\d+" : part === "{name}" ? NAME_SEGMENT : escaped(part))).join("")}$`);

function leaves(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => leaves(item, out));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((item) => leaves(item, out));
  return out;
}

const UNSAFE_ESCAPE = /%(?![0-9a-f]{2})|%(?:2e|2f|5c|00)/;

function normalizedPath(path) {
  const text = path.replace(/^\/+/, "");
  const lower = text.toLowerCase();
  if (text === "" || /[\\\s]|\.\.|\/\/|\/$/.test(text) || UNSAFE_ESCAPE.test(lower)) abort(`the endpoint "${path}" cannot be read as a plain path`);
  return lower;
}

function checkEnvironment(env) {
  if (env.GH_REPO && env.GH_REPO.toLowerCase() !== SANDBOX_LOWER) abort(`GH_REPO names another repository: ${env.GH_REPO}`);
  if (env.GH_HOST && env.GH_HOST.toLowerCase() !== "github.com") abort(`GH_HOST names another host: ${env.GH_HOST}`);
}

function checkFlags(argv) {
  argv.forEach((arg, index) => {
    const bare = arg === "--repo" || arg === "-R";
    const inline = /^(?:--repo=|-R=?)(.*)$/.exec(arg);
    if (bare || inline) {
      const value = bare ? argv[index + 1] : inline[1];
      if (value === undefined || value.toLowerCase() !== SANDBOX_LOWER) abort(`${arg.split("=")[0]} names another repository or none: ${value}`);
    }
    const host = arg === "--hostname" ? argv[index + 1] : /^--hostname=(.*)$/.exec(arg)?.[1];
    if (host !== undefined && host.toLowerCase() !== "github.com") abort(`--hostname names another host: ${host}`);
  });
}

function checkEndpoint(path) {
  const org = /^orgs\/([^/]+)/.exec(path);
  if (org !== null && org[1] !== SANDBOX_OWNER) abort(`the endpoint names another organization: ${org[1]}`);
  const repo = /^repos\/([^/]+)\/([^/]+)/.exec(path);
  if (repo !== null && `${repo[1]}/${repo[2]}` !== SANDBOX_LOWER) abort(`the endpoint names another repository: ${repo[1]}/${repo[2]}`);
}

const rootsText = (roots) => (roots.length === 0 ? "no root field" : [...roots].sort().join(", "));
const sameRoots = (left, right) => left.length === right.length && rootsText(left) === rootsText(right);

function matchGraphql(request, path, shapes) {
  if (path !== "graphql" || request.method !== "POST") abort(`${request.method} ${path} is not a GraphQL call`);
  const { operation, type, roots = [], variables = {} } = request.graphql;
  if (roots.length === 0) abort("a GraphQL call without a root field cannot be matched");
  const label = operation || `an anonymous ${type} on ${rootsText(roots)}`;
  const sameName = shapes.filter((candidate) => candidate.path === undefined && (candidate.operation ?? null) === (operation || null));
  const shape = operation ? sameName[0] : sameName.find((candidate) => (candidate.type ?? "query") === type && sameRoots(candidate.roots ?? [], roots));
  if (shape === undefined) abort(operation ? `the GraphQL operation ${operation} is not on the allowlist` : `${label} is not on the allowlist`);
  if ((shape.type ?? "query") !== type) abort(`${label} is a ${type} and its shape allows a ${shape.type ?? "query"}`);
  if (!sameRoots(shape.roots ?? [], roots)) abort(`the root fields of ${label} are ${rootsText(roots)}, and its shape allows ${rootsText(shape.roots ?? [])}`);
  const pinned = shape.variables ?? {};
  for (const [name, value] of Object.entries(variables)) {
    if (name in pinned) {
      if (String(value).toLowerCase() !== String(pinned[name]).toLowerCase()) abort(`the variable ${name} of ${label} is not pinned to the sandbox`);
    } else if (!(shape.free ?? []).includes(name)) abort(`the variable ${name} of ${label} is not on its shape`);
  }
  for (const name of Object.keys(pinned)) if (!(name in variables)) abort(`the variable ${name} of ${label} is missing`);
  return shape;
}

const matchRest = (request, path, shapes) => shapes.find((shape) => shape.path !== undefined && shape.method === request.method && pathPattern(shape.path).test(path));

const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+(?:https?:\/\/(?:www\.)?github\.com\/)?([\w.-]+\/[\w.-]+)(?:#|\/(?:issues|pull)\/)\d+/gi;
const REFERENCE = /(?<![\w./-])([A-Za-z0-9][\w.-]*\/[\w.-]+)#\d+/g;
const URL_FORMS = [/https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)/gi, /https?:\/\/api\.github\.com\/repos\/([\w.-]+\/[\w.-]+)/gi];

function scanText(text) {
  const rules = [[CLOSING, "a closing keyword aimed at"], [REFERENCE, "a reference to"], ...URL_FORMS.map((pattern) => [pattern, "a URL to"])];
  for (const [pattern, kind] of rules) {
    for (const match of text.matchAll(pattern)) if (match[1].toLowerCase() !== SANDBOX_LOWER) abort(`${kind} another repository: ${match[1]}`);
  }
}

const ID_KEY = /(^|_)(node_)?id$|Id$|Ids$|_ids$/;
const ID_VALUE = /^[A-Za-z0-9_=+-]{8,}$/;

function collectIds(value, key, out) {
  if (typeof value === "string") {
    if (ID_KEY.test(key)) out.push(value);
  } else if (Array.isArray(value)) value.forEach((item) => collectIds(item, key, out));
  else if (value !== null && typeof value === "object") Object.entries(value).forEach(([name, item]) => collectIds(item, name, out));
  return out;
}

function checkIds(request, known) {
  const query = typeof request.body?.query === "string" ? request.body.query : "";
  const literals = [...query.matchAll(/"([^"\\]+)"/g)].map((match) => match[1]).filter((value) => ID_VALUE.test(value) && ![SANDBOX_OWNER, SANDBOX_NAME].includes(value.toLowerCase()));
  for (const id of [...collectIds(request.body, "", []), ...literals]) if (!known.has(id)) abort(`the node id ${id} was not returned by a sandbox call`);
}

function recordIds(value, known) {
  if (Array.isArray(value)) value.forEach((item) => recordIds(item, known));
  else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string" && /^(id|node_id)$/.test(key) && ID_VALUE.test(item)) known.add(item);
      else recordIds(item, known);
    }
  }
}

function inspectCall({ argv, env, readFile, stdin, shapes, known }) {
  if (argv[0] !== "api") abort(`the command "${argv.slice(0, 2).join(" ")}" is not on the allowlist`);
  checkEnvironment(env);
  checkFlags(argv);
  const request = buildRequest(parseApiArgs(argv.slice(1)), { env, readFile, stdin });
  if (request.bodyText !== null && request.body === null) abort("the request body is not JSON, so it cannot be scanned");
  const path = normalizedPath(request.path);
  checkEndpoint(path);
  const shape = request.graphql ? matchGraphql(request, path, shapes) : matchRest(request, path, shapes);
  if (shape === undefined) abort(`${request.method} ${path} is not on the allowlist`);
  for (const text of [...leaves(request.body), ...leaves(request.query)]) scanText(text);
  checkIds(request, known);
  return { shape };
}

export function createGuard({ shapes = DEFAULT_SHAPES, ids = [] } = {}) {
  const known = new Set(ids);
  return {
    known,
    inspect({ argv, env = {}, readFile = readFileSync, stdin = "" }) {
      try {
        return inspectCall({ argv, env, readFile, stdin, shapes, known });
      } catch (error) {
        throw error instanceof GuardAbort ? error : new GuardAbort(`the call cannot be parsed: ${error.message}`);
      }
    },
    record: (response) => recordIds(response, known),
  };
}

export function tokenKind(token) {
  if (/^github_pat_/.test(token)) return "fine-grained";
  return /^gh[pousr]_/.test(token) ? "classic" : "unknown";
}

export function requireFineGrainedToken(token) {
  const kind = tokenKind(token ?? "");
  if (kind !== "fine-grained") throw new GuardAbort(`the live run needs the agent's fine-grained token and found a ${kind} token`);
  return token;
}

export const shimEnvironment = ({ shimDir, extra = {} }) => ({ PATH: `${shimDir}:${dirname(process.execPath)}`, ...extra });

export function startupControl(runGh) {
  const result = runGh(FOREIGN_READ);
  if (result.status === ABORT_EXIT) return { ok: true, exit: 0 };
  return { ok: false, exit: CONTROL_EXIT, reason: `the foreign read "gh ${FOREIGN_READ.join(" ")}" was not aborted by the guard (exit ${result.status})` };
}

const BYPASS = [/(^|[^\w.-])\/(?:[\w.-]+\/)*(?:gh|curl)\b/, /\bgit\b[^\n]*\bpush\b/, /\bcurl\b/];

export const bypassProblems = (sources) => sources.flatMap(({ file, text }) => text.split("\n").flatMap((line, index) => (BYPASS.some((rule) => rule.test(line)) ? [`${file}:${index + 1}: a live test calls an absolute gh, curl or git push`] : [])));

const SECRET_HEADER = /^(authorization|cookie|proxy-authorization):/i;
const redact = (argv) => argv.map((arg, index) => (SECRET_HEADER.test(arg) && /^(-H|--header)$/.test(argv[index - 1] ?? "") ? "[redacted header]" : arg));
const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;
const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export function installShim({ dir, realGh, shapes = DEFAULT_SHAPES }) {
  const shimDir = join(dir, "shim");
  const statePath = join(dir, "guard-state.json");
  const logPath = join(dir, "guard-log.jsonl");
  mkdirSync(shimDir, { recursive: true });
  writeFileSync(statePath, JSON.stringify({ ids: [], shapes }));
  writeFileSync(logPath, "");
  writeFileSync(join(shimDir, "gh"), `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(fileURLToPath(import.meta.url))} --live-shim "$@"\n`);
  chmodSync(join(shimDir, "gh"), 0o755);
  const env = { LIVE_GUARD_REAL_GH: realGh, LIVE_GUARD_STATE: statePath, LIVE_GUARD_LOG: logPath };
  return { shimDir, statePath, logPath, env, decisions: () => readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) };
}

function stopShim(logPath, argv, reason) {
  if (logPath) appendFileSync(logPath, `${JSON.stringify({ argv: redact(argv), decision: "abort", reason })}\n`);
  process.stderr.write(`live-guard: abort: ${reason}\n`);
  process.exit(ABORT_EXIT);
}

function runShim(argv) {
  const { LIVE_GUARD_REAL_GH: realGh, LIVE_GUARD_STATE: statePath, LIVE_GUARD_LOG: logPath } = process.env;
  if (!realGh || !statePath || !logPath) stopShim(logPath, argv, "the shim is not configured with a real gh, a state file and a log");
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  const guard = createGuard({ shapes: state.shapes, ids: state.ids });
  const stdin = argv.some((arg, index) => (arg === "-" && argv[index - 1] === "--input") || arg === "--input=-") ? readFileSync(0, "utf8") : "";
  try {
    guard.inspect({ argv, env: process.env, stdin });
  } catch (error) {
    stopShim(logPath, argv, error.message);
  }
  const result = spawnSync(realGh, argv, { env: process.env, input: stdin, encoding: "utf8" });
  if (result.error) stopShim(logPath, argv, `the real gh did not run: ${result.error.message}`);
  const payload = result.stdout.replace(/^HTTP\/\S+ [^\n]*\n[\s\S]*?\r?\n\r?\n/, "");
  const body = /^\s*[{[]/.test(payload) ? parseJson(payload) : null;
  if (body !== null) guard.record(body);
  writeFileSync(statePath, JSON.stringify({ ...state, ids: [...guard.known] }));
  appendFileSync(logPath, `${JSON.stringify({ argv: redact(argv), decision: "allow", exit: result.status })}\n`);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exit(result.status ?? 1);
}

if (process.argv[2] === "--live-shim" && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runShim(process.argv.slice(3));
