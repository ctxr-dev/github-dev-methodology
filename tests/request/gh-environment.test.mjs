import assert from "node:assert/strict";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { readLogin } from "../../plugins/calmer/skills/calmer/scripts/providers/github/login.mjs";
import { createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { tmpDir } from "./lib/paths.mjs";

const FAKE_GH = `#!${process.execPath}
import { appendFileSync } from "node:fs";
const env = process.env;
const args = process.argv.slice(2);
const at = args.indexOf("--hostname");
const host = at === -1 ? "github.com" : args[at + 1];
const names = ["CLICOLOR_FORCE", "GH_FORCE_TTY", "GH_HOST", "PAGER", "GH_PAGER", "NO_COLOR", "GH_PROMPT_DISABLED"];
appendFileSync(env.FAKE_GH_LOG, JSON.stringify({ args, seen: Object.fromEntries(names.map((name) => [name, env[name] ?? null])) }) + "\\n");
if (env.GH_HOST && env.GH_HOST !== host) {
  process.stderr.write("error connecting to " + env.GH_HOST + "\\n");
  process.exit(1);
}
if (env.GH_PROMPT_DISABLED !== "1") {
  process.stderr.write("gh would wait for a prompt\\n");
  process.exit(1);
}
if (args.includes("--jq")) {
  process.stdout.write("meshin-dev\\n");
  process.exit(0);
}
const forced = Boolean(env.CLICOLOR_FORCE || env.GH_FORCE_TTY);
const paint = (text) => (forced ? "\\u001b[1;34m" + text + "\\u001b[m" : text);
const body = forced ? '{\\u001b[1;34m"data"\\u001b[m:{"viewer":{"login":"meshin-dev"}}}' : '{"data":{"viewer":{"login":"meshin-dev"}}}';
process.stdout.write("HTTP/2.0 200 OK\\r\\n" + paint("X-Github-Request-Id") + ": R1\\r\\n\\r\\n" + body);
`;

const HOSTILE = { CLICOLOR_FORCE: "1", GH_FORCE_TTY: "100", GH_HOST: "ghe.example.invalid", PAGER: "less", GH_PAGER: "less" };
const ALLOWED_DEFAULT = { NO_COLOR: "1", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat", PAGER: null, CLICOLOR_FORCE: null, GH_FORCE_TTY: null };
const passThrough = { run: async (spec, execute) => ({ ...(await execute()), attempts: 1 }) };

function world(t, ambient = HOSTILE) {
  const dir = tmpDir(t, "gh-env-");
  const gh = join(dir, "gh");
  const log = join(dir, "calls.log");
  writeFileSync(gh, FAKE_GH);
  writeFileSync(log, "");
  chmodSync(gh, 0o755);
  const exec = createExec({ home: dir, env: { PATH: process.env.PATH, FAKE_GH_LOG: log, ...ambient }, read: () => JSON.stringify({ gh }) });
  const calls = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { exec, calls };
}

const transportOf = (exec, options = {}) => createTransport({ exec, scheduler: passThrough, assertSendable: async () => {}, ...options });

async function settle(call) {
  try {
    return { value: await call(), failure: null };
  } catch (error) {
    return { value: null, failure: error.message };
  }
}

async function sent(exec, options) {
  const outcome = await settle(() => transportOf(exec, options).rest("GET", "user"));
  assert.equal(outcome.failure, null);
  return outcome.value;
}

test("RL-11: a forced colour or TTY variable in the shell never colours the headers or the body of a GraphQL call", async (t) => {
  const { exec } = world(t);
  const outcome = await settle(() => transportOf(exec).graphql("query Who { viewer { login } }", {}, { operationName: "Who" }));
  assert.equal(outcome.failure, null);
  assert.deepEqual({ status: outcome.value.status, requestId: outcome.value.requestId, login: outcome.value.body.data.viewer.login }, { status: 200, requestId: "R1", login: "meshin-dev" });
});

test("RL-11: a forced colour or TTY variable in the shell never colours a REST call", async (t) => {
  const { exec } = world(t);
  const answer = await sent(exec);
  assert.deepEqual({ status: answer.status, requestId: answer.requestId, login: answer.body.data.viewer.login }, { status: 200, requestId: "R1", login: "meshin-dev" });
});

test("RL-11: a GH_HOST of another host in the shell never aims a github.com call at that host", async (t) => {
  const { exec, calls } = world(t);
  await settle(() => transportOf(exec).rest("GET", "user"));
  assert.equal(calls()[0].seen.GH_HOST, "github.com");
  assert.equal(calls()[0].args.includes("--hostname"), false);
  await sent(exec);
});

test("RL-11: a call to another host names that host both on the command line and in GH_HOST, whatever the shell holds", async (t) => {
  const { exec, calls } = world(t);
  await sent(exec, { hostname: "ghe.example.com" });
  assert.deepEqual(calls()[0].args.slice(0, 3), ["api", "-i", "--hostname"]);
  assert.equal(calls()[0].seen.GH_HOST, "ghe.example.com");
});

test("RL-11: the login read returns the login whatever colour, TTY, host or pager the shell forces", async (t) => {
  const { exec, calls } = world(t);
  const logins = [await settle(() => readLogin(exec, "github.com")), await settle(() => readLogin(exec, "ghe.example.com"))];
  assert.deepEqual(logins.map((outcome) => outcome.failure), [null, null]);
  assert.deepEqual(logins.map((outcome) => outcome.value), ["meshin-dev", "meshin-dev"]);
  assert.deepEqual(calls().map((call) => call.seen.GH_HOST), ["github.com", "ghe.example.com"]);
});

test("RL-11: gh never colours, pages or prompts: no forced colour, no TTY, GH_PAGER is cat, PAGER is gone, NO_COLOR and GH_PROMPT_DISABLED are 1", async (t) => {
  const { exec, calls } = world(t);
  await settle(() => transportOf(exec).rest("GET", "user"));
  await settle(() => readLogin(exec, "github.com"));
  assert.equal(calls().length, 2);
  for (const call of calls()) assert.deepEqual({ ...call.seen, GH_HOST: undefined }, { ...ALLOWED_DEFAULT, GH_HOST: undefined });
});

test("RL-11: a clean shell gives the same pinned environment, so the pin never depends on what the shell held", async (t) => {
  const { exec, calls } = world(t, {});
  await settle(() => transportOf(exec).rest("GET", "user"));
  assert.deepEqual(calls()[0].seen, { ...ALLOWED_DEFAULT, GH_HOST: "github.com" });
});
