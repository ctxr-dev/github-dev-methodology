import { join } from "node:path";
import { graphqlAllowed, restAllowed } from "../../../core/drift/allowlist.mjs";
import { classifyFailure } from "../../../core/drift/classify.mjs";
import { checkBody, describeFailures } from "../../../core/drift/evaluate.mjs";
import { API_VERSION } from "../transport.mjs";
import { adminName, nearName } from "../guard/classify.mjs";
import { PING_NAME, buildPing, readDocuments } from "./documents.mjs";

const SCHEMA_QUERY = "query Schema { __schema { mutationType { fields { name } } } }";
const OFFLINE = Object.freeze({ network: "GitHub could not be reached", auth: "GitHub did not accept the saved login", "rate-limit": "GitHub asked Calmer to slow down" });
const oneLine = (text) => String(text).replace(/\s+/g, " ").trim().slice(0, 300);
const notChecked = (detail, extra = {}) => ({ status: "unknown", detail, ...extra });
const broken = (detail) => ({ status: "broken", cause: "changed", detail: oneLine(detail) });

function fromFailure(error, signatures) {
  const kind = classifyFailure(signatures, "github", { status: error?.status, message: error?.message });
  return kind === "surface-changed" ? broken(error.message) : notChecked(OFFLINE[kind] ?? "GitHub did not answer as expected");
}

async function ask(call, signatures) {
  try {
    return { reply: await call() };
  } catch (error) {
    return { failed: error, result: fromFailure(error, signatures) };
  }
}

async function runRest(row, { transport, signatures }) {
  const verdict = restAllowed("GET", row.rest.path);
  if (!verdict.allowed) return notChecked(`refused: ${verdict.why}`, { refused: true });
  const { reply, result } = await ask(() => transport.rest("GET", row.rest.path), signatures);
  if (result !== undefined) return result;
  const expect = { ...row.expect, includes: (row.expect?.includes ?? []).map((item) => item.replace("{api_version}", API_VERSION)) };
  const failures = checkBody(expect, reply.body);
  return failures.length === 0 ? { status: "ok" } : broken(describeFailures(failures));
}

async function runDocuments(row, { transport, signatures, skillDir }) {
  const body = { query: buildPing(readDocuments(join(skillDir, row.schema.documents))), operationName: PING_NAME };
  const verdict = graphqlAllowed(body);
  if (!verdict.allowed) return notChecked(`refused: ${verdict.why}`, { refused: true });
  const { reply, failed, result } = await ask(() => transport.graphql(body.query, {}, { operationName: body.operationName }), signatures);
  if (failed?.verdict === "graphql") return broken(failed.message);
  if (result !== undefined) return result;
  return reply.body?.data?.__typename === "Query" ? { status: "ok" } : notChecked("GitHub did not answer as expected");
}

async function runMutations(row, { transport, signatures, known }) {
  if (!graphqlAllowed({ query: SCHEMA_QUERY }).allowed) return notChecked("refused", { refused: true });
  const { reply, result } = await ask(() => transport.graphql(SCHEMA_QUERY), signatures);
  if (result !== undefined) return result;
  const fields = reply.body?.data?.__schema?.mutationType?.fields;
  if (!Array.isArray(fields)) return notChecked("GitHub did not answer as expected");
  const accepted = new Set([...(row.schema.mutations.accepted ?? []), ...known]);
  const fresh = fields.map((field) => field.name).filter((name) => (nearName(name) || adminName(name)) && !accepted.has(name));
  return fresh.length === 0 ? { status: "ok" } : broken(`new actions that can move code: ${fresh.join(", ")}`);
}

const deprecationsQuery = (types) => `query Deprecations { ${types.map((type, at) => `t${at}: __type(name: "${type}") { name fields(includeDeprecated: true) { name isDeprecated } }`).join(" ")} }`;

async function runDeprecations(row, { transport, signatures, skillDir }) {
  const query = deprecationsQuery(row.schema.deprecations);
  if (!graphqlAllowed({ query }).allowed) return notChecked("refused", { refused: true });
  const { reply, result } = await ask(() => transport.graphql(query), signatures);
  if (result !== undefined) return result;
  const used = readDocuments(join(skillDir, "assets/documents")).map((document) => document.text).join("\n");
  const retired = Object.values(reply.body?.data ?? {}).flatMap((type) => (type?.fields ?? []).filter((field) => field.isDeprecated && new RegExp(`\\b${field.name}\\b`).test(used)).map((field) => `${type.name}.${field.name}`));
  return retired.length === 0 ? { status: "ok" } : { status: "warn", cause: "deprecated", detail: `fields being retired: ${retired.join(", ")}` };
}

function runnerOf(row) {
  if (row.kind === "rest") return runRest;
  if (row.schema?.documents !== undefined) return runDocuments;
  if (row.schema?.mutations !== undefined) return runMutations;
  return runDeprecations;
}

export function createProbes({ rows, transport, skillDir, signatures, known }) {
  const deps = { transport, skillDir, signatures, known };
  return rows.map((row) => ({ row, run: () => runnerOf(row)(row, deps) }));
}
