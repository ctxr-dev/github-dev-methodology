import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { graphqlErrors, jsonResponse, notFound } from "./routes.mjs";
import { clock, nextId, rateOf } from "./world.mjs";

const PRIMARY_DOCS = "https://docs.github.com/rest/overview/rate-limits-for-the-rest-api";
const SECONDARY_DOCS = `${PRIMARY_DOCS}#about-secondary-rate-limits`;
const DEFAULT_RETRY_AFTER = 60;
const DEFAULT_PROTO = "HTTP/2.0";

export async function loadHandlers(dir) {
  const handlers = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".mjs")).sort()) {
    const loaded = await import(pathToFileURL(join(dir, file)).href);
    const expected = file.slice(0, -".mjs".length);
    if (loaded.operation !== expected) throw new Error(`fake gh: ${file} must export operation "${expected}"`);
    if (typeof loaded.match !== "function" || typeof loaded.handle !== "function") throw new Error(`fake gh: ${file} must export match and handle`);
    handlers.push({ operation: loaded.operation, match: loaded.match, handle: loaded.handle });
  }
  return handlers;
}

const resourceOf = (request) => (request.kind === "graphql" ? "graphql" : "core");

function matches(when = {}, request) {
  if (when.method !== undefined && when.method !== request.method) return false;
  if (when.path !== undefined && when.path !== request.path) return false;
  if (when.pathPattern !== undefined && !new RegExp(when.pathPattern).test(request.path)) return false;
  return when.operation === undefined || when.operation === request.graphql?.operation;
}

function takeFault(world, request) {
  const index = world.faults.findIndex((fault) => (typeof fault.times !== "number" || fault.times > 0) && matches(fault.when, request));
  if (index < 0) return null;
  const fault = world.faults[index];
  if (typeof fault.times === "number") {
    fault.times -= 1;
    if (fault.times <= 0) world.faults.splice(index, 1);
  }
  return fault;
}

function primaryLimit(request, world) {
  const message = `API rate limit exceeded for user ID ${world.viewer?.id ?? 1}.`;
  return request.kind === "graphql" ? graphqlErrors([{ type: "RATE_LIMITED", message }]) : jsonResponse(403, { message, documentation_url: PRIMARY_DOCS });
}

function faultResponse(fault, { request, world, requestId }) {
  if (fault.kind === "secondary-limit") {
    const message = `You have exceeded a secondary rate limit. Please wait a few minutes before you try again. If you reach out to GitHub Support for help, please include the request ID ${requestId}.`;
    return jsonResponse(403, { message, documentation_url: SECONDARY_DOCS }, { "retry-after": String(fault.retryAfter ?? DEFAULT_RETRY_AFTER) });
  }
  if (fault.kind === "primary-limit") return primaryLimit(request, world);
  if (fault.kind === "graphql-errors") return graphqlErrors(fault.errors, fault.data);
  if (fault.kind === "status") return jsonResponse(fault.status, fault.body ?? { message: "Server Error" }, fault.headers);
  throw new Error(`fake gh: unknown fault kind "${fault.kind}"`);
}

function dispatch(request, world, handlers) {
  const handler = handlers.find((candidate) => candidate.match(request));
  if (handler === undefined) {
    const label = request.graphql === null ? "" : (request.graphql.operation ?? `(anonymous) ${request.graphql.roots.join(",")}`);
    const response = request.kind === "graphql" ? graphqlErrors([{ type: "NOT_IMPLEMENTED", message: `fake gh: no handler for the graphql operation ${label}` }]) : notFound();
    return { response, handler: null, charge: true };
  }
  const response = handler.handle(request, world, { nextId: () => nextId(world), now: () => world.clock.now });
  if (response === undefined || response === null) throw new Error(`fake gh: the handler ${handler.operation} returned no response`);
  return { response, handler: handler.operation, charge: true };
}

const etagOf = (text) => `W/"${createHash("sha1").update(text).digest("hex").slice(0, 32)}"`;
const bare = (etag) => String(etag).replace(/^W\//, "");

function finish({ response, charge }, { request, world, rate, resource, requestId, time }) {
  const given = Object.fromEntries(Object.entries(response.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
  let status = response.status;
  let bodyText = response.bodyText ?? (response.body === undefined ? "" : JSON.stringify(response.body));
  let spend = charge && response.free !== true;
  const headers = { date: new Date(time).toUTCString(), server: "github.com", "x-github-request-id": requestId, ...given };
  if (bodyText !== "" && headers["content-type"] === undefined) headers["content-type"] = "application/json; charset=utf-8";
  if (status === 200 && request.method === "GET" && bodyText !== "") {
    headers.etag = etagOf(bodyText);
    if (bare(request.headers["if-none-match"]) === bare(headers.etag)) {
      status = 304;
      bodyText = "";
      spend = false;
      delete headers["content-type"];
    }
  }
  if (spend) rate.remaining = Math.max(0, rate.remaining - (response.cost ?? 1));
  Object.assign(headers, {
    "x-ratelimit-limit": String(rate.limit), "x-ratelimit-remaining": String(rate.remaining), "x-ratelimit-reset": String(rate.reset),
    "x-ratelimit-resource": resource, "x-ratelimit-used": String(rate.limit - rate.remaining),
  });
  return { status, proto: world.proto ?? DEFAULT_PROTO, headers, bodyText };
}

export function respond({ request, world, handlers }) {
  const time = clock(world).tick();
  world.requestSeq = (world.requestSeq ?? 0) + 1;
  const requestId = `FAKE:${world.requestSeq}`;
  const resource = resourceOf(request);
  const rate = rateOf(world, resource);
  const fault = takeFault(world, request);
  if (fault?.kind === "raw") {
    return { response: { status: fault.status, proto: world.proto ?? DEFAULT_PROTO, headers: fault.headers ?? {}, bodyText: fault.bodyText ?? "" }, handler: null, fault: "raw" };
  }
  let outcome;
  if (fault !== null) outcome = { response: faultResponse(fault, { request, world, requestId }), handler: null, charge: false };
  else if (rate.remaining <= 0) outcome = { response: primaryLimit(request, world), handler: null, charge: false };
  else outcome = dispatch(request, world, handlers);
  const response = finish(outcome, { request, world, rate, resource, requestId, time });
  return { response, handler: outcome.handler, fault: fault?.kind ?? null };
}
