import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { validateRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { createGithubProvider } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { githubDriftMembers, githubRows, knownMutations } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/index.mjs";
import { PING, buildPing, listDocuments, readDocuments } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/documents.mjs";
import { API_VERSION } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";

const failure = (message, extra) => Object.assign(new Error(`calmer: github answered ${message}`), extra);

function fakeTransport({ rest = () => ({ status: 200, body: {} }), graphql = () => ({ status: 200, body: {} }) } = {}) {
  const calls = [];
  return {
    calls,
    async rest(method, path, options) {
      calls.push({ via: "rest", method, path, options });
      return rest(method, path, options);
    },
    async graphql(query, variables, spec) {
      calls.push({ via: "graphql", query, variables, ...(spec === undefined ? {} : { spec }) });
      return graphql(query, variables, spec);
    },
  };
}

const probesOf = (transport, known) => {
  const members = githubDriftMembers({ transport });
  return members.probes().map((probe) => (known === undefined ? probe : probe));
};
const probe = (transport, id) => probesOf(transport).find((found) => found.row.id === id);

test("the GitHub rows pass the row check and reach the table through the provider", () => {
  assert.deepEqual(validateRows(githubRows(), { root: REPO_ROOT }), []);
  const provider = createGithubProvider({ identity: { host: "github.com" }, transport: fakeTransport(), members: githubDriftMembers({ transport: fakeTransport() }) });
  assert.deepEqual(provider.contracts().map((row) => row.id), ["github.contribute-repository", "github.contribute-issue", "github.rest-versions", "github.rest-rate-limit", "github.graphql-documents", "github.graphql-merge-class", "github.graphql-deprecations"]);
  assert.deepEqual(provider.probes().map((found) => found.row.id), provider.contracts().map((row) => row.id));
});

test("a provider without these members offers no row and no probe", () => {
  const provider = createGithubProvider({ identity: { host: "github.com" }, transport: fakeTransport() });
  assert.deepEqual([provider.contracts(), provider.probes()], [[], []]);
});

test("the two GitHub checks of a session are the versions and the documents", () => {
  assert.deepEqual(githubRows().filter((row) => row.tier === "session").map((row) => row.id), ["github.rest-versions", "github.graphql-documents"]);
});

test("the contribute rows reach the provider as doctor checks and pass or fail on what GitHub answers", async () => {
  const ids = ["github.contribute-repository", "github.contribute-issue"];
  assert.deepEqual(githubRows().filter((row) => ids.includes(row.id)).map((row) => row.tier), ["doctor", "doctor"]);
  const page = { full_name: "ctxr-dev/calmer", default_branch: "main", fork: false };
  const good = fakeTransport({ rest: (method, path) => ({ status: 200, body: path.endsWith("/issues/1") ? { number: 1, title: "t", body: null, state: "open", html_url: "u" } : page }) });
  for (const id of ids) assert.deepEqual(await probe(good, id).run(), { status: "ok" }, id);
  assert.deepEqual(good.calls.map((call) => [call.method, call.path]), [["GET", "repos/ctxr-dev/calmer"], ["GET", "repos/ctxr-dev/calmer/issues/1"]]);
  const moved = fakeTransport({ rest: () => ({ status: 200, body: { ...page, full_name: "other/calmer" } }) });
  const result = await probe(moved, "github.contribute-repository").run();
  assert.equal(result.status, "broken");
  assert.match(result.detail, /full_name differs/);
  const missing = fakeTransport({ rest: () => { throw failure("404", { status: 404 }); } });
  assert.equal((await probe(missing, "github.contribute-issue").run()).status, "unknown");
});

test("the version check passes when the version in use is still offered, and fails when it is not", async () => {
  const good = fakeTransport({ rest: () => ({ status: 200, body: ["2022-11-28", API_VERSION] }) });
  assert.deepEqual(await probe(good, "github.rest-versions").run(), { status: "ok" });
  assert.deepEqual(good.calls.map((call) => [call.method, call.path]), [["GET", "versions"]]);
  const gone = fakeTransport({ rest: () => ({ status: 200, body: ["2022-11-28"] }) });
  const result = await probe(gone, "github.rest-versions").run();
  assert.equal(result.status, "broken");
  assert.match(result.detail, new RegExp(`${API_VERSION} not listed`));
});

test("a refusal to serve a version is a change, and a network or login failure is not checked", async () => {
  const changed = fakeTransport({ rest: () => { throw failure("400: The version you specified \"2026-03-10\", is not a supported version.", { status: 400, verdict: "client" }); } });
  assert.equal((await probe(changed, "github.rest-versions").run()).status, "broken");
  for (const [error, text] of [[failure("no response: getaddrinfo ENOTFOUND api.github.com", { status: 0, verdict: "transport" }), /could not be reached/], [failure("401: Bad credentials", { status: 401, verdict: "client" }), /saved login/], [failure("403: secondary rate limit", { status: 403, verdict: "secondary" }), /slow down/], [failure("404: Not Found", { status: 404, verdict: "client" }), /did not answer as expected/]]) {
    const result = await probe(fakeTransport({ rest: () => { throw error; } }), "github.rest-versions").run();
    assert.equal(result.status, "unknown", error.message);
    assert.match(result.detail, text);
  }
});

test("the rate limit row needs the core and graphql counters", async () => {
  const good = fakeTransport({ rest: () => ({ status: 200, body: { resources: { core: { remaining: 1 }, graphql: { remaining: 2 } } } }) });
  assert.equal((await probe(good, "github.rest-rate-limit").run()).status, "ok");
  const lost = fakeTransport({ rest: () => ({ status: 200, body: { resources: { core: { remaining: 1 } } } }) });
  assert.equal((await probe(lost, "github.rest-rate-limit").run()).status, "broken");
});

test("the document check sends Ping first, every shipped document after it, and names Ping as the one to run through the read path", async () => {
  const transport = fakeTransport({ graphql: () => ({ status: 200, body: { data: { __typename: "Query" } } }) });
  assert.deepEqual(await probe(transport, "github.graphql-documents").run(), { status: "ok" });
  const { via, query, spec } = transport.calls[0];
  assert.deepEqual([via, spec], ["graphql", { operationName: "Ping" }]);
  assert.ok(query.startsWith(PING));
  for (const document of readDocuments(join(SKILL_DIR, "assets/documents"))) assert.ok(query.includes(document.text), document.file);
  assert.equal(transport.calls.some((call) => call.via === "rest"), false);
});

test("every shipped GraphQL document is covered by the document check", () => {
  const onDisk = [];
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".graphql") && onDisk.push(join(dir, entry.name))));
  walk(join(SKILL_DIR, "assets/documents"));
  assert.ok(onDisk.length > 0);
  assert.deepEqual(listDocuments(join(SKILL_DIR, "assets/documents")).sort(), onDisk.sort());
});

test("a shipped document that the check would miss is named", () => {
  const sent = buildPing(readDocuments(join(SKILL_DIR, "assets/documents")).slice(0, -1));
  const missed = readDocuments(join(SKILL_DIR, "assets/documents")).filter((document) => !sent.includes(document.text));
  assert.equal(missed.length, 1);
});

test("the shipped documents share no operation name and no fragment name", () => {
  const text = readDocuments(join(SKILL_DIR, "assets/documents")).map((document) => document.text).join("\n");
  const operations = [...text.matchAll(/^\s*(?:query|mutation)\s+([A-Za-z_]\w*)/gm)].map((match) => match[1]);
  const fragments = [...text.matchAll(/^\s*fragment\s+([A-Za-z_]\w*)/gm)].map((match) => match[1]);
  assert.equal(new Set(operations).size, operations.length);
  assert.equal(new Set(fragments).size, fragments.length);
  assert.ok(!operations.includes("Ping"));
});

test("a question that GitHub no longer understands is a change, and the first error is kept", async () => {
  const transport = fakeTransport({ graphql: () => { throw failure("200: Field 'oldField' doesn't exist on type 'PullRequest'", { status: 200, verdict: "graphql" }); } });
  const result = await probe(transport, "github.graphql-documents").run();
  assert.equal(result.status, "broken");
  assert.match(result.detail, /oldField/);
});

test("a rate limit or a network failure while checking the documents is not checked", async () => {
  for (const error of [failure("200: rate limited", { status: 200, verdict: "primary" }), failure("no response", { status: 0, verdict: "transport" })]) {
    const result = await probe(fakeTransport({ rest: () => { throw error; } }), "github.graphql-documents").run();
    assert.equal(result.status, "unknown", error.message);
  }
});

test("an answer that is not the Ping answer is not checked", async () => {
  const result = await probe(fakeTransport({ rest: () => ({ status: 200, body: { data: {} } }) }), "github.graphql-documents").run();
  assert.equal(result.status, "unknown");
});

const mutationReply = (names) => ({ status: 200, body: { data: { __schema: { mutationType: { fields: names.map((name) => ({ name })) } } } } });

test("a new merge-class action that the guard does not know is a broken lock row", async () => {
  const known = knownMutations().filter((name) => /merge|enqueue|CommitOnBranch|Refs?$/.test(name));
  assert.ok(known.length > 0);
  const fresh = fakeTransport({ graphql: () => mutationReply([...known, "enqueuePullRequest2", "addComment"]) });
  const result = await probe(fresh, "github.graphql-merge-class").run();
  assert.equal(result.status, "broken");
  assert.match(result.detail, /enqueuePullRequest2/);
  assert.ok(!result.detail.includes("addComment"));
});

test("the merge-class check is read-only: its query is an introspection and no mutation is sent", async () => {
  const transport = fakeTransport({ graphql: () => mutationReply(knownMutations()) });
  assert.equal((await probe(transport, "github.graphql-merge-class").run()).status, "ok");
  assert.equal(transport.calls.length, 1);
  assert.ok(!/\bmutation\b/i.test(transport.calls[0].query));
});

test("a live action that the guard generator would refuse is flagged by name, whatever words it uses", async () => {
  const added = ["approvePullRequestFoo", "deleteRepositoryRulesetX", "updateRefX", "enqueuePullRequest2"];
  const transport = fakeTransport({ graphql: () => mutationReply([...knownMutations(), ...added, "createGistFoo"]) });
  const result = await probe(transport, "github.graphql-merge-class").run();
  assert.equal(result.status, "broken");
  for (const name of added) assert.ok(result.detail.includes(name), name);
  assert.ok(!result.detail.includes("createGistFoo"));
});

test("the merge-class row holds no word list of its own, so the guard classifier is the only definition", () => {
  const row = githubRows().find((found) => found.id === "github.graphql-merge-class");
  assert.deepEqual(Object.keys(row.schema.mutations), ["accepted"]);
});

test("an introspection answer without the list is not checked", async () => {
  const result = await probe(fakeTransport({ graphql: () => ({ status: 200, body: { data: null } }) }), "github.graphql-merge-class").run();
  assert.equal(result.status, "unknown");
});

test("a field that is being retired is a heads-up only when a shipped document reads it", async () => {
  const text = readDocuments(join(SKILL_DIR, "assets/documents")).map((document) => document.text).join("\n");
  const used = /\b(title)\b/.exec(text)?.[1] ?? "title";
  const reply = (names) => ({ status: 200, body: { data: { t0: { name: "Issue", fields: names.map((name) => ({ name, isDeprecated: true })) } } } });
  const warned = await probe(fakeTransport({ graphql: () => reply([used]) }), "github.graphql-deprecations").run();
  assert.equal(warned.status, "warn");
  assert.match(warned.detail, new RegExp(`Issue\\.${used}`));
  const quiet = await probe(fakeTransport({ graphql: () => reply(["zzNeverReadField"]) }), "github.graphql-deprecations").run();
  assert.equal(quiet.status, "ok");
});

test("no probe sends a mutation, whatever documents ship", async () => {
  const transport = fakeTransport({ rest: () => ({ status: 200, body: { data: { __typename: "Query" }, resources: { core: { remaining: 1 }, graphql: { remaining: 1 } } } }), graphql: () => mutationReply([]) });
  for (const found of probesOf(transport)) await found.run();
  const asked = transport.calls.filter((entry) => entry.via === "graphql");
  for (const call of asked) assert.ok(call.spec?.operationName === "Ping" || !/\bmutation\b/i.test(call.query));
  for (const call of asked.filter((entry) => entry.spec?.operationName !== undefined)) assert.equal(call.spec.operationName, "Ping");
  for (const call of transport.calls.filter((entry) => entry.via === "rest")) assert.equal(call.method, "GET");
});
