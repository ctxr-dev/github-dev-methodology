import { GhUsageError } from "./args.mjs";
import { parseDocument } from "./graphql.mjs";

const INTEGER = /^[+-]?\d+$/;
const KEY = /^([^[\]]+)((?:\[[^[\]]*\])*)$/;
const SUBKEY = /\[([^[\]]*)\]/g;
const PLACEHOLDER = /\{(owner|repo|branch)\}/g;
const OPERATION_FIELD = "operationName";

function magicValue(text, { readFile, stdin }) {
  if (text.startsWith("@")) return text === "@-" ? stdin : readFile(text.slice(1));
  if (INTEGER.test(text) && Number.isSafeInteger(Number(text))) return Number(text);
  if (text === "true") return true;
  if (text === "false") return false;
  if (text === "null") return null;
  return text;
}

function assignKey(root, key, value) {
  const match = KEY.exec(key);
  if (match === null) throw new GhUsageError(`invalid field key "${key}"`);
  const subs = [...match[2].matchAll(SUBKEY)].map((part) => part[1]);
  if (subs.length === 0) {
    root[match[1]] = value;
    return;
  }
  let holder = root;
  let slot = match[1];
  subs.forEach((sub, index) => {
    const last = index === subs.length - 1;
    if (holder[slot] === undefined) holder[slot] = sub === "" ? [] : {};
    const container = holder[slot];
    if (sub === "") {
      if (last) container.push(value);
      else {
        const created = {};
        container.push(created);
        holder = created;
        slot = subs[index + 1];
      }
    } else if (last) container[sub] = value;
    else {
      holder = container;
      slot = sub;
    }
  });
}

export function sortedDeep(value) {
  if (Array.isArray(value)) return value.map(sortedDeep);
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedDeep(value[key])]));
  return value;
}

function fillPlaceholders(endpoint, env) {
  return endpoint.replace(PLACEHOLDER, (_, name) => {
    const [owner, repo] = String(env.GH_REPO ?? "").split("/");
    const value = { owner, repo }[name];
    if (!value) throw new GhUsageError(`the placeholder {${name}} needs GH_REPO`);
    return value;
  });
}

function queryOf(params) {
  const entries = Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [key, value] of entries) if (typeof value === "object" && value !== null) throw new GhUsageError(`the field "${key}" cannot go into a query string`);
  return Object.fromEntries(entries.map(([key, value]) => [key, String(value)]));
}

function graphqlOf(body) {
  const query = typeof body?.query === "string" ? body.query : "";
  const document = parseDocument(query);
  return { operation: body?.[OPERATION_FIELD] ?? document.operation, type: document.type, roots: document.roots, query, variables: body?.variables ?? {} };
}

function groupGraphqlVariables(params) {
  const top = {};
  const variables = {};
  for (const [key, value] of Object.entries(params)) (key === "query" || key === OPERATION_FIELD ? top : variables)[key] = value;
  return Object.keys(variables).length > 0 ? { ...top, variables } : top;
}

function parseHeaders(lines) {
  const headers = {};
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) throw new GhUsageError(`invalid header "${line}"`);
    headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  return headers;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function buildRequest(parsed, { env = {}, readFile, stdin = "" }) {
  const [rawPath, rawQuery = ""] = fillPlaceholders(parsed.endpoint, env).replace(/^\/+/, "").split("?");
  const path = `/${rawPath}`;
  const kind = rawPath === "graphql" ? "graphql" : "rest";
  const params = {};
  for (const { key, value, typed } of parsed.fields) assignKey(params, key, typed ? magicValue(value, { readFile, stdin }) : value);
  const hasFields = parsed.fields.length > 0;
  const method = parsed.method ?? (kind === "graphql" || hasFields || parsed.input !== null ? "POST" : "GET");
  const query = Object.fromEntries(new URLSearchParams(rawQuery));
  let bodyText = null;
  if (parsed.input !== null) {
    bodyText = parsed.input === "-" ? stdin : readFile(parsed.input);
    Object.assign(query, queryOf(params));
  } else if (method === "GET" || method === "HEAD") Object.assign(query, queryOf(params));
  else if (kind === "graphql" || hasFields) bodyText = JSON.stringify(sortedDeep(kind === "graphql" ? groupGraphqlVariables(params) : params));
  const body = bodyText === null ? null : parseJson(bodyText);
  return {
    kind, method, path, segments: rawPath.split("/"), query: Object.fromEntries(Object.entries(query).sort(([a], [b]) => (a < b ? -1 : 1))),
    headers: parseHeaders(parsed.headers), bodyText, body, host: parsed.hostname ?? env.GH_HOST ?? "github.com",
    graphql: kind === "graphql" ? graphqlOf(body) : null,
  };
}
