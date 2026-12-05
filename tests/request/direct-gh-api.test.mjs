import assert from "node:assert/strict";
import { test } from "node:test";
import { checks, directApiProblems, sourcesOf } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/request-layer.mjs";
import { REPO_ROOT } from "./lib/paths.mjs";

const CHECK = "request-layer sends GitHub calls only through the transport";
const LOGIN = 'const result = exec.run("gh", ["api", ...hostArgs, "user", "--jq", ".login"], { timeout: LOGIN_TIMEOUT_MS });';
const problem = (path) => `${path} calls gh api directly: send the request through the transport`;

test("a direct gh api call is caught in every call form", () => {
  for (const source of [
    'const result = exec.run("gh", ["api", endpoint, "--jq", ".node_id"], { cwd });',
    "exec.run('gh', ['api', endpoint]);",
    'exec.run(\n  "gh",\n  [\n    "api",\n    endpoint,\n  ],\n);',
    'spawnSync("gh", ["api", "x"]);',
    'execFileSync("gh", ["api", "x"], { encoding: "utf8" });',
  ]) assert.deepEqual(directApiProblems([["core/x.mjs", source]]), [problem("core/x.mjs")], source);
});

test("the transport, which sends a variable argument list, and other gh calls are not caught", () => {
  for (const source of [
    'const result = exec.run("gh", args, { cwd });',
    'exec.run("gh", ["auth", "token"]);',
    'exec.run("git", ["api"]);',
    'const note = "gh api is sent by the transport";',
  ]) assert.deepEqual(directApiProblems([["providers/github/transport.mjs", source]]), [], source);
});

test("the login read is allowed in the file that owns it and nowhere else", () => {
  assert.deepEqual(directApiProblems([["bootstrap.mjs", LOGIN]]), []);
  assert.deepEqual(directApiProblems([["providers/github/login.mjs", LOGIN]]), []);
  assert.deepEqual(directApiProblems([["core/x.mjs", LOGIN]]), [problem("core/x.mjs")]);
});

test("another direct read in the file that owns the login read is caught", () => {
  const other = 'exec.run("gh", ["api", endpoint, "--jq", ".node_id"]);';
  assert.deepEqual(directApiProblems([["bootstrap.mjs", `${LOGIN}\n${other}`]]), [problem("bootstrap.mjs")]);
});

test("each file with a direct call gives one problem, in file order", () => {
  const read = 'exec.run("gh", ["api", endpoint]);';
  assert.deepEqual(directApiProblems([["a.mjs", `${read}\n${read}`], ["b.mjs", "const x = 1;"], ["c.mjs", read]]), [problem("a.mjs"), problem("c.mjs")]);
});

test("the real tree makes no direct gh api call except the login read", () => {
  assert.deepEqual(directApiProblems(sourcesOf(REPO_ROOT)), []);
});

test("the release check is registered and passes on the real tree", async () => {
  const check = checks.find((entry) => entry.name === CHECK);
  assert.ok(check, CHECK);
  assert.deepEqual(await check.run(REPO_ROOT), []);
});
