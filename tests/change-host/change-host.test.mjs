import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CHANGE_HOST_METHODS, NEUTRAL_ENUMS, checkPerson, checkProvider } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createGithubProvider, githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { UnmappedValue, botLogin, checkOf, createChangeHost, createRefUrl, failureClassOf, mapEnum, mapping, personOf } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { runProviderContract } from "../seams/lib/provider-contract.mjs";
import { REPO } from "../tools/classify-operations.mjs";

const SCRIPTS = join(REPO, "plugins/calmer/skills/calmer/scripts");
const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const enums = JSON.parse(readFileSync(join(REPO, "tests/fixtures/change-host/dump/enums.json"), "utf8")).enums;
const unused = async () => {
  throw new Error("not under test");
};
const otherPorts = { snapshot: unused, merge: unused, requestReviews: unused, queue: unused };

function recordingTransport(answers = {}) {
  const calls = [];
  const answer = (kind) => async (...args) => {
    calls.push({ kind, args });
    return answers[kind]?.(...args) ?? { status: 200, body: {} };
  };
  return { calls, graphql: answer("graphql"), rest: answer("rest") };
}

const makeProvider = () => createGithubProvider({ identity: IDENTITY, transport: recordingTransport(), changeHost: otherPorts });

test("the neutral port holds on the fake provider and the GitHub adapter passes the contract suite", () => {
  assert.deepEqual(checkProvider(createFakeProvider()), []);
  assert.deepEqual(checkProvider(makeProvider()), []);
  for (const name of CHANGE_HOST_METHODS) assert.equal(typeof makeProvider().changeHost[name], "function", name);
});
runProviderContract("github adapter", makeProvider);

test("the adapter refuses to build without a transport and the registry entry carries the static guard data", () => {
  assert.throws(() => createGithubProvider({ identity: IDENTITY }), /needs a transport/);
  assert.equal(githubHost.id, "github");
  assert.deepEqual([...githubHost.hosts], ["github.com"]);
  assert.equal(githubHost.guardPatterns(), makeProvider().guardPatterns());
  assert.ok(githubHost.guardPatterns().length > 800);
});

test("no module under the core folders imports a provider", () => {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".mjs") && /(?:from|import\()\s*["'][^"']*\/providers\//.test(readFileSync(path, "utf8"))) found.push(path);
    }
  };
  walk(join(SCRIPTS, "core"));
  assert.deepEqual(found, []);
});

test("every enum value fetched from the schema is mapped, nothing else is, and every target is a neutral word", () => {
  const neutral = { mergeState: NEUTRAL_ENUMS.mergeState, reviewState: NEUTRAL_ENUMS.reviewState, decision: NEUTRAL_ENUMS.decision, checkState: NEUTRAL_ENUMS.checkState, checkResult: NEUTRAL_ENUMS.checkResult, association: NEUTRAL_ENUMS.association, viewerPermission: NEUTRAL_ENUMS.viewerPermission };
  for (const [group, entry] of Object.entries(mapping.enums)) {
    const fetched = enums[group.split("/")[0]];
    assert.deepEqual(Object.keys(entry.values).sort(), [...fetched].sort(), group);
    for (const [from, to] of Object.entries(entry.values)) {
      if (neutral[entry.to] !== undefined && to !== null) assert.ok(neutral[entry.to].includes(to), `${group} ${from} -> ${to}`);
      if (entry.to === "queueState") assert.match(to, /^[a-z_]+$/);
    }
  }
  assert.deepEqual(new Set(Object.keys(enums)), new Set(Object.keys(mapping.enums).map((group) => group.split("/")[0])));
});

test("a value the host adds later, a null, an inherited key and a wrong type all fail loudly", () => {
  for (const value of ["BRAND_NEW", "", "approved", "__proto__", "constructor", "toString", null, undefined, 7, {}]) {
    assert.throws(() => mapEnum("MergeStateStatus", value), UnmappedValue, String(value));
  }
  assert.throws(() => mapEnum("NoSuchEnum", "CLEAN"), UnmappedValue);
  assert.throws(() => mapEnum("__proto__", "CLEAN"), UnmappedValue);
  assert.equal(mapEnum("PullRequestReviewDecision", null), "none");
  assert.equal(mapEnum("PullRequestReviewDecision", undefined), "none");
  assert.equal(mapEnum("MergeStateStatus", "DIRTY"), "conflicts");
  assert.equal(mapEnum("StatusState/result", "PENDING"), null);
  assert.ok(Object.isFrozen(mapping) && Object.isFrozen(mapping.enums));
});

test("people: a bot keeps one bot suffix, a mannequin is unknown and the result satisfies the port", () => {
  assert.equal(botLogin("dependabot"), "dependabot[bot]");
  assert.equal(botLogin("dependabot[bot]"), "dependabot[bot]");
  const bot = personOf({ __typename: "Bot", login: "dependabot", id: "B1" }, { association: "NONE" });
  assert.deepEqual([bot.login, bot.kind, bot.id], ["dependabot[bot]", "bot", "B1"]);
  assert.equal(personOf({ __typename: "User", login: "renovate[bot]" }).kind, "bot");
  assert.equal(personOf({ __typename: "Mannequin", login: "ghost" }).kind, "unknown");
  const owner = personOf({ __typename: "User", login: "octo", id: "U1" }, { association: "OWNER", writeAccess: true });
  assert.deepEqual(checkPerson(owner), []);
  assert.deepEqual([owner.association, owner.writeAccess], ["owner", true]);
  assert.throws(() => personOf({ login: "x" }, { association: "STRANGER" }), UnmappedValue);
});

test("failure class: a lost runner, a timeout and a cancel are infra, a red test is test, success has none", () => {
  assert.equal(failureClassOf({ result: "timed_out" }), "infra");
  assert.equal(failureClassOf({ result: "cancelled" }), "infra");
  assert.equal(failureClassOf({ result: "failure", summary: "The runner has received a shutdown signal." }), "infra");
  assert.equal(failureClassOf({ result: "failure", summary: "3 tests failed" }), "test");
  assert.equal(failureClassOf({ result: "failure" }), "test");
  assert.equal(failureClassOf({ result: "success" }), null);
  assert.equal(failureClassOf({ result: "neutral" }), null);
});

test("checks: a check run and a status context map to neutral rows, an open run has no result", () => {
  const run = checkOf({ __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "FAILURE", isRequired: true, run_attempt: 2, summary: "lost communication with the server" });
  assert.deepEqual(run, { name: "build", required: true, state: "completed", result: "failure", attempt: 2, failureClass: "infra" });
  const open = checkOf({ __typename: "CheckRun", name: "lint", status: "IN_PROGRESS", conclusion: null });
  assert.deepEqual([open.state, open.result, open.attempt, open.failureClass, open.required], ["running", null, null, null, false]);
  const status = checkOf({ __typename: "StatusContext", context: "ci/legacy", state: "PENDING", isRequired: true });
  assert.deepEqual([status.name, status.state, status.result, status.attempt], ["ci/legacy", "running", null, null]);
  assert.throws(() => checkOf({ __typename: "CheckRun", name: "x", status: "NOVEL", conclusion: null }), UnmappedValue);
});

test("refUrl builds the four kinds on the host of the repository and refuses anything that is not plain", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const url = createRefUrl(IDENTITY);
  assert.equal(url({ kind: "commit", sha }), `https://github.com/acme/widgets/commit/${sha}`);
  assert.equal(url({ kind: "file", sha, path: "src/a b/#c.mjs", line: 12 }), `https://github.com/acme/widgets/blob/${sha}/src/a%20b/%23c.mjs#L12`);
  assert.equal(url({ kind: "pull", number: 7 }), "https://github.com/acme/widgets/pull/7");
  assert.equal(url({ kind: "issue", number: 7 }), "https://github.com/acme/widgets/issues/7");
  assert.equal(createRefUrl({ host: "ghe.example.com", owner: "o", repo: "r" })({ kind: "pull", number: 1 }), "https://ghe.example.com/o/r/pull/1");
  for (const bad of [{ kind: "commit", sha: "zz" }, { kind: "commit", sha: `${sha}/../x` }, { kind: "pull", number: 0 }, { kind: "pull", number: 1.5 }, { kind: "pull", number: "7" }, { kind: "issue", number: -1 }, { kind: "file", sha, path: "a", line: 0 }, { kind: "tree" }, {}, null]) {
    assert.throws(() => url(bad), TypeError, JSON.stringify(bad));
  }
});

test("reply, resolveThread and rerunChecks go through the transport with the right input and refuse bad input before a call", async () => {
  const transport = recordingTransport({
    graphql: (query) => ({ status: 200, body: { data: query.includes("Reply") ? { addPullRequestReviewThreadReply: { comment: { id: "C1", url: "https://x/c1" } } } : { resolveReviewThread: { thread: { id: "T1", isResolved: true } } } } }),
  });
  const host = createChangeHost({ transport, identity: IDENTITY });
  assert.deepEqual(await host.reply({ threadId: "T1", body: "fixed in abc" }), { posted: true, id: "C1", url: "https://x/c1" });
  assert.deepEqual(transport.calls[0].args[1], { input: { pullRequestReviewThreadId: "T1", body: "fixed in abc" } });
  assert.deepEqual(await host.resolveThread({ threadId: "T1" }), { resolved: true });
  assert.deepEqual(await host.rerunChecks({ runId: 77 }), { rerun: true });
  assert.deepEqual(transport.calls[2].args, ["POST", "repos/acme/widgets/actions/runs/77/rerun-failed-jobs"]);
  const before = transport.calls.length;
  await assert.rejects(host.reply({ threadId: "T1", body: "  " }), TypeError);
  await assert.rejects(host.reply({ threadId: "", body: "x" }), TypeError);
  await assert.rejects(host.resolveThread({}), TypeError);
  await assert.rejects(host.rerunChecks({ runId: "77/../x" }), TypeError);
  await assert.rejects(host.rerunChecks({ runId: 0 }), TypeError);
  assert.equal(transport.calls.length, before);
});

test("a resolve that GitHub did not apply is an error and a host failure reaches the caller", async () => {
  const stuck = createChangeHost({ transport: recordingTransport({ graphql: () => ({ body: { data: { resolveReviewThread: { thread: { id: "T1", isResolved: false } } } } }) }), identity: IDENTITY });
  await assert.rejects(stuck.resolveThread({ threadId: "T1" }), /did not resolve/);
  const failing = createChangeHost({ transport: { graphql: async () => { throw new Error("boom"); }, rest: async () => { throw new Error("down"); } }, identity: IDENTITY });
  await assert.rejects(failing.reply({ threadId: "T1", body: "x" }), /boom/);
  await assert.rejects(failing.rerunChecks({ runId: 1 }), /down/);
});
