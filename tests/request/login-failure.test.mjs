import assert from "node:assert/strict";
import { test } from "node:test";
import { productionTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { EXIT, printThrown } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { RequestFailed } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";

const GATES = [
  "gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)",
  "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
  "gh: Too Many Requests (HTTP 429)",
];
const AUTH_FAILURES = [
  "gh: To get started with GitHub CLI, please run:  gh auth login",
  "gh: Bad credentials (HTTP 401)",
  "gh: Resource not accessible by integration (HTTP 403)",
];

const neverBuilt = () => {
  throw new Error("the scheduler must not be built when the login cannot be read");
};

async function failureOf({ stderr, stdout = "", status = 1 }) {
  const exec = { run: () => ({ status, signal: null, stdout, stderr, error: null }) };
  const transport = productionTransport({ home: "/h", host: "github.com", exec, atomic: {}, assertSendable: async () => {}, makeScheduler: neverBuilt });
  return transport.rest("GET", "user").then(() => assert.fail("the login read must fail"), (error) => error);
}

async function printed(error) {
  const lines = [];
  const exit = await printThrown(error, { errorLine: async (line) => lines.push(line), fixedError: (line) => lines.push(line) });
  return { exit, text: lines.join("\n") };
}

const assertNoStack = (text) => {
  assert.doesNotMatch(text, /unexpected error/);
  assert.doesNotMatch(text, /\n\s+at |\.mjs:\d+/);
};

test("RL-9: a rate limit on the login read is named as one, ends with exit 3 and prints no stack", async () => {
  for (const stderr of GATES) {
    const error = await failureOf({ stderr });
    assert.ok(error instanceof RequestFailed, stderr);
    assert.equal(error.verdict, "secondary", stderr);
    const { exit, text } = await printed(error);
    assert.equal(exit, EXIT.notReady, stderr);
    assert.match(text, /rate limit/i, stderr);
    assert.doesNotMatch(text, /gh auth login/, stderr);
    assertNoStack(text);
  }
});

test("RL-9: a login read that fails for another reason still says to run gh auth login, ends with exit 1 and prints no stack", async () => {
  const failures = [...AUTH_FAILURES.map((stderr) => ({ stderr })), { stderr: "", stdout: "\n", status: 0 }];
  for (const failure of failures) {
    const error = await failureOf(failure);
    assert.ok(error instanceof RequestFailed, JSON.stringify(failure));
    assert.equal(error.verdict, "client", JSON.stringify(failure));
    const { exit, text } = await printed(error);
    assert.equal(exit, EXIT.error, JSON.stringify(failure));
    assert.match(text, /run gh auth login/, JSON.stringify(failure));
    assert.doesNotMatch(text, /rate limit/i, JSON.stringify(failure));
    assertNoStack(text);
  }
});
