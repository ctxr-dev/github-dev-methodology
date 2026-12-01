import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFakeGh, installFakeGh } from "../../helpers/fake-gh/install.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";

const SANDBOX = "acme/widgets";
const world = () => seedWorld({ viewer: { login: "octo", id: 7 }, repos: [SANDBOX] });

test("a gh on PATH is the fake: the shim answers gh --version and the call is logged", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const out = fake.run(["--version"]);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /^gh version 2\.104\.0 \(\d{4}-\d{2}-\d{2}\)\nhttps:\/\/github\.com\/cli\/cli\/releases\/tag\/v2\.104\.0\n$/);
  assert.deepEqual(fake.calls().map(({ n, kind, argv, exit }) => ({ n, kind, argv, exit })), [{ n: 1, kind: "version", argv: ["--version"], exit: 0 }]);
});

test("gh api -i prints the status line, the sorted headers and the body of the answer, as the real gh does", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const out = fake.run(["api", "-i", "/user"]);
  assert.equal(out.status, 0);
  const [head, body] = out.stdout.split("\r\n\r\n");
  const lines = head.split(/\r?\n/);
  assert.equal(lines[0], "HTTP/2.0 200 OK");
  assert.ok(lines.includes("X-Ratelimit-Remaining: 4999") && lines.includes("X-Ratelimit-Limit: 5000") && lines.includes("X-Ratelimit-Resource: core"), head);
  assert.equal(JSON.parse(body).login, "octo");
  assert.deepEqual(lines.slice(1).map((line) => line.split(":")[0]), lines.slice(1).map((line) => line.split(":")[0]).sort());
});

test("an unauthenticated call exits 4 with the gh message and no request is counted", (t) => {
  const fake = createFakeGh(t);
  const out = fake.run(["api", "/user"]);
  assert.deepEqual([out.status, out.stdout], [4, ""]);
  assert.match(out.stderr, /^To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token\.\n$/);
  assert.equal(fake.run(["auth", "status"]).status, 1);
  assert.equal(fake.run(["auth", "status"]).stderr, "You are not logged into any GitHub hosts. To log in, run: gh auth login\n");
  assert.equal(fake.world().rate, undefined);
});

test("a token in the environment counts as a login, as it does for the real gh", (t) => {
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "octo", id: 7 } }) });
  fake.update((current) => { current.auth = null; });
  assert.equal(fake.run(["api", "/user"]).status, 4);
  const withToken = fake.run(["api", "/user"], { env: { GH_TOKEN: "SEED-token-in-env" } });
  assert.equal(withToken.status, 0);
  assert.match(fake.run(["auth", "status"], { env: { GH_TOKEN: "SEED-token-in-env" } }).stdout, /Logged in to github\.com account octo \(GH_TOKEN\)/);
  assert.doesNotMatch(JSON.stringify(fake.calls()), /SEED-token-in-env/);
});

test("a secondary limit injected into the world answers 403 with retry-after, the rate headers and exit 1", (t) => {
  const fake = createFakeGh(t, { world: world() });
  fake.inject({ kind: "secondary-limit", when: { method: "GET", path: "/user" }, times: 1, retryAfter: 45 });
  const out = fake.run(["api", "-i", "/user"]);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /^HTTP\/2\.0 403 Forbidden\n/);
  assert.match(out.stdout, /Retry-After: 45\r\n/);
  assert.match(out.stdout, /X-Ratelimit-Remaining: 5000\r\n/);
  assert.match(out.stderr, /^gh: You have exceeded a secondary rate limit\. Please wait a few minutes before you try again\. .* \(HTTP 403\)\n$/);
  assert.equal(fake.run(["api", "/user"]).status, 0);
});

test("a graphql answer with errors exits 1, keeps the data and names the error", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const query = "query Probe($o: String!, $n: String!) { viewer { login } repository(owner: $o, name: $n) { name } }";
  const out = fake.run(["api", "graphql", "-f", `query=${query}`, "-f", "o=acme", "-f", "n=missing"]);
  assert.equal(out.status, 1);
  assert.equal(out.stderr, "gh: fake gh: no handler for the graphql operation Probe\n");
  assert.deepEqual(JSON.parse(out.stdout), { errors: [{ type: "NOT_IMPLEMENTED", message: "fake gh: no handler for the graphql operation Probe" }] });
  const single = fake.run(["api", "graphql", "-f", "query=query Q($o: String!, $n: String!) { repository(owner: $o, name: $n) { name } }", "-f", "o=acme", "-f", "n=missing"]);
  assert.equal(single.status, 1);
  assert.deepEqual(JSON.parse(single.stdout), { data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "Could not resolve to a Repository with the name 'acme/missing'.", path: ["repository"] }] });
  assert.equal(single.stderr, "gh: Could not resolve to a Repository with the name 'acme/missing'.\n");
});

test("a repeated etag answers 304 with exit 1 and the status on stderr, as the real gh does", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const first = fake.run(["api", "-i", `repos/${SANDBOX}`]);
  const etag = /Etag: (.+)\r\n/.exec(first.stdout)[1];
  const again = fake.run(["api", "-i", "-H", `If-None-Match: ${etag}`, `repos/${SANDBOX}`]);
  assert.equal(again.status, 1);
  assert.match(again.stdout, /^HTTP\/2\.0 304 Not Modified\n/);
  assert.equal(again.stderr, "gh: HTTP 304\n");
  assert.equal(again.stdout.endsWith("\r\n\r\n"), true);
});

test("a command that the fake does not serve fails loudly and is logged as unsupported", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const out = fake.run(["pr", "merge", "5"]);
  assert.equal(out.status, 1);
  assert.match(out.stderr, /^fake gh: the command "pr merge" is not implemented/);
  assert.equal(fake.calls()[0].kind, "unsupported");
});

test("a fake gh with no world or log named stops with exit 99 and writes nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-bare-"));
  try {
    const fake = installFakeGh({ dir });
    const result = spawnSync(join(fake.binDir, "gh"), ["--version"], { env: { PATH: process.env.PATH }, encoding: "utf8" });
    assert.deepEqual([result.status, result.stdout], [99, ""]);
    assert.match(result.stderr, /FAKE_GH_WORLD and FAKE_GH_LOG/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a body can come from stdin or from a file and the request is logged with it", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-body-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "body.json"), '{"title":"from a file"}');
  fake.run(["api", "-X", "POST", "repos/acme/widgets/issues", "--input", "-"], { input: '{"title":"from stdin"}' });
  fake.run(["api", "-X", "POST", "repos/acme/widgets/issues", "--input", join(dir, "body.json")]);
  assert.deepEqual(fake.calls().map((entry) => entry.body), [{ title: "from stdin" }, { title: "from a file" }]);
});

test("a call that is unknown to every handler is a 404 for rest and the log names it", (t) => {
  const fake = createFakeGh(t, { world: world() });
  const out = fake.run(["api", "repos/acme/widgets/issues"]);
  assert.equal(out.status, 1);
  assert.equal(out.stderr, "gh: Not Found (HTTP 404)\n");
  assert.deepEqual(fake.calls().map(({ handler, status }) => ({ handler, status })), [{ handler: null, status: 404 }]);
});
