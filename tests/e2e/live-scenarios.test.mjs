import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { openShim } from "../../e2e/live/session.mjs";
import { SANDBOX_SLUG, carriesRunTag, namesOf, newRunId } from "../../e2e/live/identity.mjs";
import { liveShapes } from "../../e2e/live/shapes.mjs";
import { cleanupRun, seedSandbox, selectRunObjects } from "../../e2e/live/sandbox.mjs";
import { liveScenarios } from "../../e2e/live/scenarios/index.mjs";
import { chooseField, chooseTypes, permissionProblem } from "../../e2e/live/scenarios/plan-sync.mjs";
import { stacksScenario } from "../../e2e/live/scenarios/reads.mjs";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";
import { buildPing, readDocuments } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/documents.mjs";
import { findMarked } from "../../plugins/calmer/skills/calmer/scripts/providers/github/work-items.mjs";
import { DEFAULT_SHAPES, createGuard } from "../helpers/live-guard.mjs";

const RUN = newRunId(new Date(Date.UTC(2026, 11, 5, 14, 30, 0)), () => "a1b2");
const NAMES = namesOf(RUN);
const OTHER_RUN = "e2e-20261201000000-ffff";
const REPO = `repos/${SANDBOX_SLUG}`;
const DOCUMENTS = new URL("../../plugins/calmer/skills/calmer/assets/documents/", import.meta.url);
const SHA = "a".repeat(40);
const ID = "R_kgDOWF1FEg";
const SANDBOX_VARIABLES = { owner: "ctxr-dev", name: "calmer-e2e-sandbox" };

const reply = (data, ok = true) => ({ ok, status: ok ? 0 : 1, data, text: ok ? "" : String(data) });

function recorder(handler) {
  const calls = [];
  const call = (method, path, body) => {
    calls.push({ method, path, body });
    return handler(method, path, body);
  };
  call.calls = calls;
  return call;
}

function verdict(argv, { stdin = "", ids = [] } = {}) {
  try {
    createGuard({ shapes: liveShapes(RUN), ids }).inspect({ argv, env: {}, stdin });
    return "allow";
  } catch (error) {
    return error.message;
  }
}

const restVerdict = (method, path, body) => verdict(["api", "-i", "-X", method, path, ...(body === undefined ? [] : ["--input", "-"])], { stdin: body === undefined ? "" : JSON.stringify(body) });
const graphqlVerdict = (query, variables, ids = [], extra = {}) => verdict(["api", "graphql", "-i", "--input", "-"], { stdin: JSON.stringify({ query, variables, ...extra }), ids });
const documentText = (file) => readFileSync(new URL(file, DOCUMENTS), "utf8");

test("a run id carries the date and a suffix, and every name of a run carries the run id", () => {
  assert.equal(RUN, "e2e-20261205143000-a1b2");
  assert.match(NAMES.planId, /^[a-z][a-z0-9-]{0,31}$/);
  for (const name of [NAMES.baseBranch, NAMES.headBranch, NAMES.file, NAMES.label, NAMES.archivedLabel, NAMES.title("epic")]) assert.ok(name.includes(RUN), name);
  assert.ok(NAMES.archivedLabel.length <= 50);
  assert.equal(carriesRunTag(NAMES.title("epic")), true);
  assert.equal(carriesRunTag("bug"), false);
  assert.notEqual(newRunId(new Date(0), () => "0001"), newRunId(new Date(0), () => "0002"));
});

test("cleanup selects the pull requests and issues of this run and nothing else", () => {
  const selected = selectRunObjects({
    runId: RUN,
    pulls: [{ number: 1, head: { ref: NAMES.headBranch } }, { number: 2, head: { ref: `${OTHER_RUN}/head` } }, { number: 3, head: { ref: "feature/x" } }],
    issues: [{ number: 4, title: NAMES.title("epic") }, { number: 5, title: `[${OTHER_RUN}] epic` }, { number: 6, title: "untagged" }, { number: 7, title: NAMES.title("pull"), pull_request: {} }],
  });
  assert.deepEqual(selected, { pulls: [1], issues: [4] });
});

test("an empty sandbox receives one first commit through the contents API and a seeded one is left alone", () => {
  const empty = recorder((method) => (method === "GET" ? reply([]) : reply({ commit: { sha: SHA } })));
  assert.equal(seedSandbox(empty).seeded, true);
  assert.deepEqual(empty.calls.map((call) => `${call.method} ${call.path}`), [`GET ${REPO}/branches?per_page=1`, `PUT ${REPO}/contents/README.md`]);
  assert.match(Buffer.from(empty.calls[1].body.content, "base64").toString(), /calmer-e2e-sandbox/);
  const seeded = recorder(() => reply([{ name: "main" }]));
  assert.equal(seedSandbox(seeded).seeded, false);
  assert.equal(seeded.calls.length, 1);
  assert.equal(seedSandbox(recorder(() => reply("boom", false))).ok, false);
});

test("cleanup closes and deletes only the objects of its own run and counts a missing object as gone", () => {
  const calls = recorder((method, path) => {
    if (method === "GET" && path.includes("/pulls")) return reply([{ number: 1, head: { ref: NAMES.headBranch } }, { number: 2, head: { ref: "feature/x" } }]);
    if (method === "GET" && path.includes("/issues")) return reply([{ number: 4, title: NAMES.title("epic") }, { number: 6, title: "untagged" }]);
    if (method === "DELETE" && path.endsWith(encodeURIComponent(NAMES.label))) return reply("Not Found (HTTP 404)", false);
    return reply({});
  });
  assert.deepEqual(cleanupRun(calls, NAMES).failed, []);
  assert.deepEqual(calls.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`), [
    `PATCH ${REPO}/pulls/1`, `PATCH ${REPO}/issues/4`,
    `DELETE ${REPO}/git/refs/heads/${NAMES.headBranch}`, `DELETE ${REPO}/git/refs/heads/${NAMES.queueBranch}`, `DELETE ${REPO}/git/refs/heads/${NAMES.baseBranch}`,
    `DELETE ${REPO}/labels/${encodeURIComponent(NAMES.archivedLabel)}`, `DELETE ${REPO}/labels/${encodeURIComponent(NAMES.label)}`,
  ]);
  assert.match(cleanupRun(recorder(() => reply("denied", false)), NAMES).failed.join("\n"), /denied/);
});

test("every REST call of the live scenarios passes the guard and a call on another object aborts", () => {
  const allowed = [
    ["GET", `${REPO}/branches?per_page=1`], ["PUT", `${REPO}/contents/README.md`, { message: "m", content: "Zm9v" }], ["GET", `${REPO}/branches/main`],
    ["POST", `${REPO}/git/refs`, { ref: `refs/heads/${NAMES.baseBranch}`, sha: SHA }], ["PUT", `${REPO}/contents/${NAMES.file}`, { message: "m", content: "Zm9v", branch: NAMES.headBranch }],
    ["POST", `${REPO}/pulls`, { title: NAMES.title("pull"), head: NAMES.headBranch, base: NAMES.baseBranch, body: "b" }], ["GET", `${REPO}/pulls?state=open&per_page=100`],
    ["GET", `${REPO}/pulls/7`], ["PATCH", `${REPO}/pulls/7`, { state: "closed" }], ["POST", `${REPO}/pulls/7/reviews`, { event: "COMMENT", body: "b", comments: [{ path: NAMES.file, line: 1, side: "RIGHT", body: "c" }] }],
    ["PUT", `${REPO}/pulls/7/merge-async`, { sha: SHA, merge_method: "squash" }], ["GET", `${REPO}/collaborators?per_page=100`], ["GET", `${REPO}/collaborators/meshin-dev/permission`],
    ["GET", `${REPO}/stacks`], ["GET", `${REPO}/rulesets`], ["GET", `${REPO}/labels?per_page=100&page=1`], ["POST", `${REPO}/labels`, { name: NAMES.label, color: "ededed", description: "d" }],
    ["PATCH", `${REPO}/labels/${encodeURIComponent(NAMES.label)}`, { new_name: NAMES.archivedLabel, color: "CFD3D7", description: "d" }],
    ["DELETE", `${REPO}/labels/${encodeURIComponent(NAMES.archivedLabel)}`], ["DELETE", `${REPO}/labels/${encodeURIComponent(NAMES.label)}`],
    ["DELETE", `${REPO}/git/refs/heads/${NAMES.baseBranch}`], ["DELETE", `${REPO}/git/refs/heads/${NAMES.headBranch}`],
    ["GET", `${REPO}/issues?state=open&per_page=100`], ["PATCH", `${REPO}/issues/4`, { state: "closed", state_reason: "not_planned" }], ["GET", "user"],
  ];
  for (const [method, path, body] of allowed) assert.equal(restVerdict(method, path, body), "allow", `${method} ${path}`);
  const refused = [
    ["DELETE", `${REPO}/labels/bug`], ["PATCH", `${REPO}/labels/bug`, { new_name: "x" }], ["DELETE", `${REPO}/git/refs/heads/${OTHER_RUN}/head`],
    ["DELETE", `${REPO}/git/refs/heads/feature/x`], ["PUT", `${REPO}/contents/other.md`, { message: "m", content: "Zm9v" }], ["DELETE", `${REPO}`],
    ["DELETE", "repos/other/repo/git/refs/heads/x"], ["PUT", `${REPO}/pulls/7/merge`, { sha: SHA }],
  ];
  for (const [method, path, body] of refused) assert.notEqual(restVerdict(method, path, body), "allow", `${method} ${path}`);
});

test("the shipped documents and the anonymous documents of the pr loop pass the guard, and other roots or owners abort", () => {
  const pull = { ...SANDBOX_VARIABLES, number: 7 };
  const allowed = [
    [documentText("work-items/preflight-repo.graphql"), SANDBOX_VARIABLES, []],
    [documentText("work-items/preflight-org.graphql"), { login: "ctxr-dev" }, []],
    [documentText("work-items/create-issue.graphql"), { input: { repositoryId: ID, title: "t" } }, [ID]],
    [documentText("work-items/add-blocked-by.graphql"), { input: { issueId: "I_kwDOAAAA1", blockingIssueId: "I_kwDOAAAA2" } }, ["I_kwDOAAAA1", "I_kwDOAAAA2"]],
    [documentText("work-items/readback.graphql"), pull, []],
    [documentText("work-items/marked-issues.graphql"), { query: "repo:ctxr-dev/calmer-e2e-sandbox x", after: null }, []],
    ["query Snapshot($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { id } }", pull, []],
    ["query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { id } } }", pull, []],
    ["mutation($input: AddPullRequestReviewThreadReplyInput!) { addPullRequestReviewThreadReply(input: $input) { comment { id } } }", { input: { pullRequestReviewThreadId: "PRRT_kwDOAAAA1", body: "b" } }, ["PRRT_kwDOAAAA1"]],
    ["mutation($input: ResolveReviewThreadInput!) { resolveReviewThread(input: $input) { thread { isResolved } } }", { input: { threadId: "PRRT_kwDOAAAA1" } }, ["PRRT_kwDOAAAA1"]],
    ["mutation($input: RequestReviewsByLoginInput!) { requestReviewsByLogin(input: $input) { clientMutationId } }", { input: { pullRequestId: "PR_kwDOAAAA1", userLogins: ["octo"], union: true } }, ["PR_kwDOAAAA1"]],
  ];
  for (const [query, variables, ids] of allowed) assert.equal(graphqlVerdict(query, variables, ids), "allow", query.slice(0, 60));
  assert.equal(graphqlVerdict(buildPing(readDocuments(fileURLToPath(DOCUMENTS))), {}, [], { operationName: "Ping" }), "allow");
  assert.notEqual(graphqlVerdict("{ viewer { login } }", {}), "allow");
  assert.notEqual(graphqlVerdict(documentText("work-items/preflight-org.graphql"), { login: "other" }), "allow");
  assert.notEqual(graphqlVerdict("query Snapshot($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { id } }", { owner: "other", name: "x", number: 1 }), "allow");
});

test("a forbidden organization read fails with both permission names and never as unavailable", () => {
  const message = permissionProblem(new Error("Resource not accessible by personal access token"));
  assert.match(message, /"Issue types: read"/);
  assert.match(message, /"Issue fields: read"/);
  assert.doesNotMatch(permissionProblem(new Error("socket hang up")), /Issue types/);
});

test("plan types and fields are chosen from what the organization defines", () => {
  assert.deepEqual(chooseTypes(new Map([["Task", "1"], ["Bug", "2"], ["Feature", "3"]])), { epic: "Feature", child: "Task" });
  assert.deepEqual(chooseTypes(new Map([["Epic", "1"], ["Task", "2"]])), { epic: "Epic", child: "Task" });
  assert.equal(chooseTypes(new Map()), null);
  const select = { __typename: "IssueFieldSingleSelect", name: "Priority", dataType: "SINGLE_SELECT", options: [{ id: "1", name: "High" }] };
  const many = { __typename: "IssueFieldMultiSelect", name: "Areas", dataType: "MULTI_SELECT", options: [{ id: "1", name: "A" }] };
  const number = { __typename: "IssueFieldNumber", name: "Effort", dataType: "NUMBER" };
  assert.deepEqual(chooseField(new Map([["Areas", many], ["Priority", select], ["Effort", number]])), { name: "Priority", value: "High" });
  assert.deepEqual(chooseField(new Map([["Areas", many], ["Effort", number]])), { name: "Effort", value: 3 });
  assert.equal(chooseField(new Map([["Areas", many]])), null);
});

test("the registered scenarios cover every family of the live run, with the seed first and the cleanup last", () => {
  const names = liveScenarios(NAMES).map((scenario) => scenario.name);
  for (const family of [/^sandbox:/, /^plan sync:/, /^labels:/, /^pr loop:/, /^merge-async:/, /^stacks:/, /^documents:/, /^rulesets:/, /^merge queue:/]) assert.ok(names.some((name) => family.test(name)), String(family));
  assert.match(names[0], /^sandbox:/);
  assert.match(names.at(-1), /^cleanup:/);
});

test("the live session forwards a request body to gh and the shapes of the run to the guard", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "e2e-live-session-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "gh"), "#!/bin/sh\n/bin/cat\n");
  chmodSync(join(dir, "gh"), 0o755);
  const session = openShim({ env: { PATH: `${dir}:${process.env.PATH}` }, shapes: [...DEFAULT_SHAPES, { method: "PUT", path: "repos/{repo}/contents/readme.md" }] });
  t.after(() => session.close());
  const put = session.runGh(["api", "-X", "PUT", `${REPO}/contents/README.md`, "--input", "-"], { input: '{"message":"m"}' });
  assert.equal(put.status, 0, put.stderr);
  assert.equal(put.stdout, '{"message":"m"}');
  const refused = session.runGh(["api", "-X", "DELETE", `${REPO}/contents/README.md`]);
  assert.equal(refused.status, 98);
});

test("the stacks scenario runs against the fake gh and its checks pass", async (t) => {
  const fake = createFakeGh(t, { world: seedWorld({ repos: [SANDBOX_SLUG], stacks: { [SANDBOX_SLUG]: [] } }) });
  const gh = (args, options = {}) => fake.run(args, { input: options.input ?? "" });
  const { checks } = await stacksScenario().run({ gh });
  assert.equal(checks.length, 2);
  assert.deepEqual(checks.filter((entry) => !entry.ok), []);
});

test("the plan-sync creator listing passes the guard with the path the code builds, and a shape that is not listed still aborts", async () => {
  const paths = [];
  const transport = { rest: async (method, path) => (paths.push(`${method} ${path}`), { status: 200, body: [] }) };
  await findMarked(transport, { owner: "ctxr-dev", repo: "calmer-e2e-sandbox", planId: "p1", since: "2026-12-07T10:00:00.000Z", creator: "meshin-dev" });
  assert.equal(paths.length, 1);
  const [method, path] = paths[0].split(" ");
  assert.match(path, /^repos\/ctxr-dev\/calmer-e2e-sandbox\/issues\?creator=meshin-dev&since=.+&state=all&per_page=100&page=1$/);
  assert.equal(restVerdict(method, path), "allow");
  const unlisted = liveShapes(RUN).filter((shape) => !(shape.method === "GET" && shape.path === "repos/{repo}/issues"));
  assert.throws(() => createGuard({ shapes: unlisted, ids: [] }).inspect({ argv: ["api", "-i", "-X", method, path], env: {}, stdin: "" }), /is not on the allowlist/);
  for (const [verb, other] of [["GET", `${REPO}/issues/events`], ["DELETE", `${REPO}/issues`], ["GET", "repos/other/repo/issues?creator=meshin-dev&since=x&state=all&per_page=100&page=1"]]) assert.notEqual(restVerdict(verb, other), "allow", `${verb} ${other}`);
});
