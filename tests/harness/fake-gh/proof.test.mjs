import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";

const INSTALL = new URL("../../helpers/fake-gh/install.mjs", import.meta.url).href;
const SEED = new URL("../../helpers/fake-gh/seed.mjs", import.meta.url).href;

test("a scenario that makes no GitHub call ends with 0 invocations in the log", (t) => {
  const fake = createFakeGh(t, { world: seedWorld() });
  assert.deepEqual(fake.calls(), []);
  assert.doesNotThrow(() => fake.assertNoCalls());
});

test("every invocation is logged, whatever its outcome, and the zero-call proof fails and lists them", (t) => {
  const fake = createFakeGh(t, { world: seedWorld() });
  fake.run(["--version"]);
  fake.run(["api", "/nope"]);
  fake.run(["pr", "list"]);
  fake.run(["api", "--jq", ".x", "/user"]);
  assert.deepEqual(fake.calls().map(({ n, kind, exit }) => [n, kind, exit]), [[1, "version", 0], [2, "api", 1], [3, "unsupported", 1], [4, "usage", 1]]);
  assert.throws(() => fake.assertNoCalls(), (error) => error.message.startsWith("fake gh: expected 0 calls and found 4:") && error.message.includes("#2 gh api /nope"));
});

test("a log entry holds the time of the world clock, the working directory and the request without a credential", (t) => {
  const fake = createFakeGh(t, { world: seedWorld() });
  fake.run(["api", "-X", "POST", "-H", "Authorization: token SEED-header-secret", "-H", "X-Keep: yes", "repos/o/r/issues", "-f", "title=t"], { cwd: tmpdir() });
  const [entry] = fake.calls();
  assert.equal(entry.at, "2026-01-01T00:00:01.000Z");
  assert.equal(entry.cwd, realpathSync(tmpdir()));
  assert.deepEqual([entry.method, entry.path, entry.body], ["POST", "/repos/o/r/issues", { title: "t" }]);
  assert.deepEqual(entry.headers, { authorization: "[redacted]", "x-keep": "yes" });
  assert.doesNotMatch(JSON.stringify(entry), /SEED-header-secret/);
});

test("a forbidden call is refused with exit 99, logged with its reason, and fails the assertion", (t) => {
  const fake = createFakeGh(t, { world: seedWorld(), failOnForbidden: false });
  const out = fake.run(["api", "graphql", "-f", "query=mutation { dismissPullRequestReview(input: {pullRequestReviewId: \"R\", message: \"m\"}) { clientMutationId } }"]);
  assert.equal(out.status, 99);
  assert.match(out.stderr, /^fake gh: forbidden call: dismissPullRequestReview/);
  assert.match(fake.calls()[0].forbidden, /never dismisses a review/);
  assert.throws(() => fake.assertNoForbidden(), /forbidden call/);
});

test("a test that makes a forbidden call fails even when the code under test swallows the error", () => {
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-forbidden-"));
  try {
    const file = join(dir, "swallow.test.mjs");
    writeFileSync(file, [
      'import { test } from "node:test";',
      `import { createFakeGh } from ${JSON.stringify(INSTALL)};`,
      `import { seedWorld } from ${JSON.stringify(SEED)};`,
      'test("swallows", (t) => {',
      "  const fake = createFakeGh(t, { world: seedWorld() });",
      '  fake.run(["api", "repos/o/r/pulls/5/reviews", "-f", "event=APPROVE"]);',
      "});",
      'test("clean", (t) => {',
      "  const fake = createFakeGh(t, { world: seedWorld() });",
      '  fake.run(["--version"]);',
      "});",
      "",
    ].join("\n"));
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== "NODE_TEST_CONTEXT"));
    const result = spawnSync(process.execPath, ["--test", file], { encoding: "utf8", env });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /✖ swallows/);
    assert.match(result.stdout, /✔ clean/);
    assert.match(result.stdout, /a review with the event APPROVE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
