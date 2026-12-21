import { RequestFailed } from "../../core/request/errors.mjs";
import { assertSendable as checkSendable } from "../../core/secrets/index.mjs";

export const API_VERSION = "2026-03-10";
export const VERSION_HEADER = "X-GitHub-Api-Version";
export const CALL_TIMEOUT_MS = 60_000;
export const GITHUB_HOST = "github.com";

export const ghEnvironment = (host = GITHUB_HOST) => Object.freeze({
  CLICOLOR_FORCE: undefined,
  GH_FORCE_TTY: undefined,
  PAGER: undefined,
  GH_PAGER: "cat",
  NO_COLOR: "1",
  GH_PROMPT_DISABLED: "1",
  GH_HOST: host ?? GITHUB_HOST,
});

const SECONDARY_PATTERN = /secondary rate limit|abuse detection|abuse rate/i;
const STATUS_LINE = /^HTTP\/\d(?:\.\d)?[ \t]+(\d{3})(?:[ \t]+([^\r\n]*))?\r?\n/;
const BLANK_LINE = /(?:^|\r?\n)\r?\n/;
const FIELD_KEY = /^[A-Za-z_][\w.[\]-]*$/;
const MESSAGE_LIMIT = 300;

const verdictOf = (kind, extra = {}) => Object.freeze({ kind, failure: kind !== "ok", retryAfterMs: null, resetAtMs: null, resource: null, ...extra });
const oneLine = (text) => String(text).replace(/\s+/g, " ").trim().slice(0, MESSAGE_LIMIT);
const textOf = (args, input) => [...args, ...(typeof input === "string" ? [input] : [])].join("\n");

function bodyOf(text) {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

export function parseResponse(stdout) {
  const raw = String(stdout ?? "");
  const headers = Object.create(null);
  const head = STATUS_LINE.exec(raw);
  if (head === null) return { status: 0, headers, body: null };
  const rest = raw.slice(head[0].length);
  const split = BLANK_LINE.exec(rest);
  for (const line of (split === null ? rest : rest.slice(0, split.index)).split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at <= 0) continue;
    const name = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    headers[name] = name in headers ? `${headers[name]}, ${value}` : value;
  }
  return { status: Number(head[1]), headers, body: split === null ? null : bodyOf(rest.slice(split.index + split[0].length)) };
}

const HTTP_DATE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const httpDateMs = (text) => (HTTP_DATE.test(text ?? "") ? Date.parse(text) : Number.NaN);

function retryAfterMs(headers) {
  const raw = headers["retry-after"];
  const seconds = raw === undefined || raw === "" ? Number.NaN : Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const until = httpDateMs(raw);
  if (!Number.isFinite(until)) return undefined;
  const sent = httpDateMs(headers.date);
  return Number.isFinite(sent) ? Math.max(0, until - sent) : null;
}

function resetAtMs(headers) {
  const raw = headers["x-ratelimit-reset"];
  const seconds = raw === undefined || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : null;
}

export function classify({ status, headers = {}, body = null }) {
  const message = typeof body === "string" ? body : String(body?.message ?? "");
  const quota = { resource: headers["x-ratelimit-resource"] ?? null, resetAtMs: resetAtMs(headers) };
  if (status === 403 || status === 429) {
    const wait = retryAfterMs(headers);
    if (wait !== undefined) return verdictOf("secondary", { retryAfterMs: wait });
    if (headers["x-ratelimit-remaining"] === "0") return verdictOf("primary", quota);
    return SECONDARY_PATTERN.test(message) || status === 429 ? verdictOf("secondary") : verdictOf("forbidden");
  }
  if (status === 0) return verdictOf("transport");
  if (status >= 500) return verdictOf("server");
  if (status < 200 || status >= 300) return verdictOf("client");
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  if (errors.length === 0) return verdictOf("ok");
  if (errors.some((error) => error?.type === "RATE_LIMITED")) return verdictOf("primary", { ...quota, resource: quota.resource ?? "graphql" });
  if (errors.some((error) => SECONDARY_PATTERN.test(String(error?.message ?? "")))) return verdictOf("secondary", { retryAfterMs: retryAfterMs(headers) ?? null });
  return verdictOf("graphql");
}

export function firstError(body) {
  if (Array.isArray(body?.errors) && body.errors.length > 0) {
    const first = body.errors[0];
    return typeof first === "string" ? first : String(first?.message ?? "");
  }
  return typeof body === "string" ? body.split("\n")[0] : String(body?.message ?? "");
}

export function errorText({ status, headers = {}, body = null }) {
  const first = oneLine(firstError(body));
  const id = headers["x-github-request-id"];
  return `calmer: github answered ${status === 0 ? "no response" : status}${first === "" ? "" : `: ${first}`}${id ? ` (request ${oneLine(id)})` : ""}`;
}

const OPERATION_NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;
const IGNORED_TOKENS = /"""(?:\\"""|[^"\\]|\\(?!""")|"(?!""))*"""|"(?:\\.|[^"\\\n\r])*"|#[^\n\r]*|,/g;

export function isMutation(query, operationName) {
  const text = String(query);
  if (operationName === undefined) return /\bmutation\b/i.test(text);
  if (!OPERATION_NAME.test(operationName)) return true;
  const code = text.replace(IGNORED_TOKENS, " ");
  const headers = [...code.matchAll(new RegExp(`(?:^|[\\s}])(query|mutation|subscription)\\s+${operationName}(?![_0-9A-Za-z])`, "g"))];
  return headers.length !== 1 || headers[0][1] !== "query";
}

function interpret(result) {
  const parsed = parseResponse(result.stdout);
  if (parsed.status !== 0) return { ...parsed, verdict: classify(parsed) };
  const detail = oneLine(String(result.stderr ?? "").split("\n")[0] || result.error?.message || "");
  return { ...parsed, body: detail, verdict: verdictOf("transport") };
}

export function createTransport({ exec, scheduler, assertSendable = checkSendable, apiVersion = API_VERSION, hostname = null, timeoutMs = CALL_TIMEOUT_MS }) {
  const hostArgs = hostname === null || hostname === GITHUB_HOST ? [] : ["--hostname", hostname];
  const env = ghEnvironment(hostname);

  async function send(args, { input, ...spec }) {
    await assertSendable(textOf(args, input));
    const outcome = await scheduler.run(spec, async () => interpret(exec.run("gh", args, { ...(input === undefined ? {} : { input }), timeout: timeoutMs, env })));
    const requestId = outcome.headers["x-github-request-id"] ?? null;
    if (outcome.verdict.failure) throw new RequestFailed(errorText(outcome), { status: outcome.status, requestId, verdict: outcome.verdict.kind });
    return Object.freeze({ status: outcome.status, body: outcome.body, requestId, attempts: outcome.attempts });
  }

  const graphql = (query, variables = {}, { operationName, ...spec } = {}) => send(["api", "graphql", "-i", ...hostArgs, "--input", "-"], { resource: "graphql", ...spec, write: isMutation(query, operationName) || spec.write === true, input: JSON.stringify({ query, variables, ...(operationName === undefined ? {} : { operationName }) }) });

  function rest(method, path, { fields = {}, body, ...spec } = {}) {
    const verb = String(method).toUpperCase();
    if (!/^[A-Z]+$/.test(verb)) throw new TypeError("calmer: a REST method is plain upper-case letters");
    if (typeof path !== "string" || path === "" || path.startsWith("-")) throw new TypeError("calmer: a REST path never starts with a dash");
    const args = ["api", "-i", ...hostArgs, "-X", verb, "-H", `${VERSION_HEADER}: ${apiVersion}`];
    for (const [key, value] of Object.entries(fields)) {
      if (!FIELD_KEY.test(key)) throw new TypeError(`calmer: "${key}" is not a field name`);
      args.push("-f", `${key}=${value}`);
    }
    if (body !== undefined) args.push("--input", "-");
    return send([...args, path], { resource: "core", ...spec, write: (verb !== "GET" && verb !== "HEAD") || spec.write === true, input: body === undefined ? undefined : JSON.stringify(body) });
  }

  return Object.freeze({ graphql, rest });
}
