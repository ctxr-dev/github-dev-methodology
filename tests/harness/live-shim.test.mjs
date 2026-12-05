import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";
import { ABORT_EXIT, CONTROL_EXIT, DEFAULT_SHAPES, FOREIGN_READ, SANDBOX_REPO, installShim, shimEnvironment, startupControl } from "../helpers/live-guard.mjs";

const REPOSITORY = "query SandboxRepository($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id nameWithOwner } }";
const BY_ID = "query UsesRepositoryId($repositoryId: ID!) { node(id: $repositoryId) { id } }";
const SHAPES = [...DEFAULT_SHAPES, { operation: "UsesRepositoryId", type: "query", roots: ["node"], variables: {}, free: ["repositoryId"] }];

function live(t) {
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "octo", id: 7 }, repos: [SANDBOX_REPO, "octocat/hello-world"] }) });
  const dir = mkdtempSync(join(tmpdir(), "live-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const shim = installShim({ dir, realGh: join(fake.binDir, "gh"), shapes: SHAPES });
  const env = { ...shimEnvironment({ shimDir: shim.shimDir }), ...shim.env, ...fake.env };
  const gh = (args, { input = "", env: extra = {} } = {}) => {
    const result = spawnSync("gh", args, { env: { ...env, ...extra }, input, encoding: "utf8" });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  return { fake, shim, gh, env, dir };
}

const graphql = (query, ...fields) => ["api", "graphql", "-f", `query=${query}`, ...fields.flatMap((field) => ["-f", field])];

test("an allowed call goes through the shim to the real gh and the decision is logged", (t) => {
  const { fake, shim, gh } = live(t);
  const out = gh(["api", `repos/${SANDBOX_REPO}`]);
  assert.equal(out.status, 0);
  assert.equal(JSON.parse(out.stdout).full_name, SANDBOX_REPO);
  assert.equal(fake.calls().length, 1);
  assert.deepEqual(shim.decisions().map(({ decision, exit }) => [decision, exit]), [["allow", 0]]);
});

test("a call off the allowlist aborts before it reaches the real gh", (t) => {
  const { fake, shim, gh } = live(t);
  const out = gh(["api", "-X", "DELETE", `repos/${SANDBOX_REPO}`]);
  assert.deepEqual([out.status, out.stdout], [ABORT_EXIT, ""]);
  assert.match(out.stderr, /^live-guard: abort: DELETE repos\/ctxr-dev\/calmer-e2e-sandbox is not on the allowlist\n$/);
  fake.assertNoCalls();
  assert.deepEqual(shim.decisions().map(({ decision }) => decision), ["abort"]);
});

test("the startup negative control: a foreign read is aborted before any live test, and a guard that lets it through exits 3", (t) => {
  const { fake, gh } = live(t);
  assert.deepEqual(startupControl(gh), { ok: true, exit: 0 });
  fake.assertNoCalls();
  const broken = startupControl(() => ({ status: 0 }));
  assert.equal(broken.ok, false);
  assert.equal(broken.exit, CONTROL_EXIT);
  assert.match(broken.reason, /was not aborted by the guard \(exit 0\)/);
  assert.equal(FOREIGN_READ[1].startsWith("repos/octocat/"), true);
});

test("a poisoned PATH does not win: the call goes through the shim, and an unreduced PATH would lose it", (t) => {
  const { fake, shim, gh } = live(t);
  const poison = mkdtempSync(join(tmpdir(), "live-poison-"));
  t.after(() => rmSync(poison, { recursive: true, force: true }));
  const marker = join(poison, "ran");
  writeFileSync(join(poison, "gh"), `#!/bin/sh\necho poisoned > '${marker}'\nexit 0\n`);
  chmodSync(join(poison, "gh"), 0o755);
  const reduced = shimEnvironment({ shimDir: shim.shimDir, extra: { ...shim.env, ...fake.env } });
  assert.equal(reduced.PATH.includes(poison), false);
  const kept = spawnSync("gh", ["api", "rate_limit"], { env: reduced, encoding: "utf8" });
  assert.equal(kept.status, 0);
  assert.equal(existsSync(marker), false);
  assert.equal(shim.decisions().length, 1);
  const unreduced = spawnSync("gh", ["api", "rate_limit"], { env: { ...reduced, PATH: `${poison}:${reduced.PATH}` }, encoding: "utf8" });
  assert.equal(unreduced.status, 0);
  assert.equal(existsSync(marker), true);
  assert.equal(shim.decisions().length, 1);
  void gh;
});

test("a node id that one call returned is accepted in the next call, and an invented id is not", (t) => {
  const { fake, gh } = live(t);
  const invented = gh(graphql(BY_ID, "repositoryId=MDEwOlNEEDinvented1"));
  assert.equal(invented.status, ABORT_EXIT);
  assert.match(invented.stderr, /the node id MDEwOlNEEDinvented1 was not returned by a sandbox call/);
  const first = gh(graphql(REPOSITORY, "owner=ctxr-dev", "name=calmer-e2e-sandbox"));
  assert.equal(first.status, 0, first.stderr);
  const id = JSON.parse(first.stdout).data.repository.id;
  const second = gh(graphql(BY_ID, `repositoryId=${id}`));
  assert.notEqual(second.status, ABORT_EXIT);
  assert.match(second.stderr, /no handler for the graphql operation UsesRepositoryId/);
  assert.equal(fake.calls().length, 2);
});

test("a node id returned to a call made with -i is recorded from the body after the status line and the headers", (t) => {
  const { fake, gh } = live(t);
  const withHeaders = (args) => ["api", "-i", ...args.slice(1)];
  const first = gh(withHeaders(graphql(REPOSITORY, "owner=ctxr-dev", "name=calmer-e2e-sandbox")));
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /^HTTP\/2\.0 200 OK\n(?:[^\n]+\r\n)+\r\n\{/);
  const id = JSON.parse(first.stdout.slice(first.stdout.indexOf("\r\n\r\n") + 4)).data.repository.id;
  const second = gh(withHeaders(graphql(BY_ID, `repositoryId=${id}`)));
  assert.notEqual(second.status, ABORT_EXIT, second.stderr);
  assert.match(second.stderr, /no handler for the graphql operation UsesRepositoryId/);
  assert.equal(fake.calls().length, 2);
  const invented = gh(withHeaders(graphql(BY_ID, "repositoryId=MDEwOlNEEDinvented1")));
  assert.equal(invented.status, ABORT_EXIT);
  assert.match(invented.stderr, /the node id MDEwOlNEEDinvented1 was not returned by a sandbox call/);
  assert.equal(fake.calls().length, 2);
});

test("a body from stdin is scanned before the call and passes through when it is clean", (t) => {
  const { fake, gh } = live(t);
  const bad = gh(["api", "-X", "POST", `repos/${SANDBOX_REPO}/issues`, "--input", "-"], { input: '{"title":"t","body":"fixes other/repo#4"}' });
  assert.equal(bad.status, ABORT_EXIT);
  assert.match(bad.stderr, /a closing keyword aimed at another repository: other\/repo/);
  fake.assertNoCalls();
  const good = gh(["api", "-X", "POST", `repos/${SANDBOX_REPO}/issues`, "--input", "-"], { input: '{"title":"t","body":"plain"}' });
  assert.notEqual(good.status, ABORT_EXIT);
  assert.deepEqual(fake.calls().map((entry) => entry.body), [{ title: "t", body: "plain" }]);
});

test("a credential in the argv is redacted in the decision log", (t) => {
  const { shim, gh } = live(t);
  gh(["api", "-H", "Authorization: token SEED-live-secret", "rate_limit"]);
  const [entry] = shim.decisions();
  assert.deepEqual(entry.argv, ["api", "-H", "[redacted header]", "rate_limit"]);
  assert.doesNotMatch(JSON.stringify(shim.decisions()), /SEED-live-secret/);
});

test("a shim that is not configured, or a real gh that cannot run, aborts", (t) => {
  const { shim, gh } = live(t);
  mkdirSync(join(shim.shimDir, "x"), { recursive: true });
  const bare = spawnSync("gh", ["api", "rate_limit"], { env: { PATH: shimEnvironment({ shimDir: shim.shimDir }).PATH }, encoding: "utf8" });
  assert.equal(bare.status, ABORT_EXIT);
  assert.match(bare.stderr, /the shim is not configured/);
  const missing = gh(["api", "rate_limit"], { env: { LIVE_GUARD_REAL_GH: join(shim.shimDir, "no-such-gh") } });
  assert.equal(missing.status, ABORT_EXIT);
  assert.match(missing.stderr, /the real gh did not run/);
});
