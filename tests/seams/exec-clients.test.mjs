import assert from "node:assert/strict";
import { test } from "node:test";
import { ExecRefused, createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir } from "./lib/tmp.mjs";

const RULES = "/home/dana/.codex/rules/calmer.rules";
const ALLOWED = [
  ["claude", ["--version"]], ["codex", ["--version"]], ["omp", ["--version"]],
  ["claude", ["--help"]], ["codex", ["--help"]], ["omp", ["--help"]],
  ["claude", ["plugin", "--help"]], ["codex", ["plugin", "marketplace", "--help"]], ["omp", ["plugin", "install", "--help"]],
  ["claude", ["plugin", "validate", "/plugins/calmer"]],
  ["codex", ["execpolicy", "check", "--rules", RULES, "gh", "pr", "merge", "5"]],
];
const REFUSED = [
  ["claude", []], ["claude", ["-p", "hello"]], ["claude", ["--version", "--verbose"]], ["claude", ["plugin", "install", "x@y"]],
  ["claude", ["plugin", "validate"]], ["claude", ["plugin", "validate", "--fix"]], ["claude", ["plugin", "validate", "a", "b"]],
  ["codex", ["exec", "ls"]], ["codex", ["execpolicy", "check", "gh"]], ["codex", ["plugin", "validate", "/plugins/calmer"]],
  ["omp", ["plugin", "validate", "/plugins/calmer"]], ["omp", ["-p", "hi"]], ["omp", ["--version;id"]],
];
const OTHER = [["node", ["-v"]], ["curl", ["https://example.com"]], ["sh", ["-c", "id"]], ["/usr/bin/claude", ["--version"]], ["Claude", ["--version"]], ["ssh", ["--version"]]];

function session(t, overrides = {}) {
  const calls = [];
  const spawnSyncImpl = (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 0, signal: null, stdout: "ok", stderr: "" };
  };
  const spawnImpl = () => {
    throw new Error("a stream must never start a client");
  };
  const exec = createExec({ home: tmpDir(t, "exec-clients-"), env: { PATH: "/usr/bin:/bin:relative/bin" }, spawnSyncImpl, spawnImpl, ...overrides });
  return { exec, calls };
}

test("a client runs with each read-only argument list that the drift list names, and no path of it is recorded", (t) => {
  const { exec, calls } = session(t);
  for (const [client, args] of ALLOWED) assert.equal(exec.run(client, args).stdout, "ok", `${client} ${args.join(" ")}`);
  assert.deepEqual(calls.map((call) => [call.command, call.args]), ALLOWED);
  for (const call of calls) {
    assert.deepEqual(call.options.stdio, ["pipe", "pipe", "pipe"]);
    assert.equal(call.options.env.PATH, "/usr/bin:/bin");
  }
});

test("every other argument list of a client is refused and nothing starts", (t) => {
  const { exec, calls } = session(t);
  for (const [client, args] of REFUSED) {
    assert.throws(() => exec.run(client, args), (error) => error instanceof ExecRefused && /runs only with the read-only arguments/.test(error.message), `${client} ${args.join(" ")}`);
  }
  assert.deepEqual(calls, []);
});

test("a program that is not git, gh, ps or one of the three clients is still refused", (t) => {
  const { exec, calls } = session(t);
  for (const [tool, args] of OTHER) assert.throws(() => exec.run(tool, args), (error) => error instanceof ExecRefused && /not a program that calmer runs/.test(error.message), tool);
  assert.deepEqual(calls, []);
});

test("git still needs its record while a client needs none", (t) => {
  const { exec } = session(t);
  assert.throws(() => exec.run("git", ["--version"]), (error) => error instanceof ExecRefused && /no readable record of git/.test(error.message));
  assert.equal(exec.run("claude", ["--version"]).status, 0);
});

test("the stream never starts a client", async (t) => {
  const { exec } = session(t);
  const result = await exec.execStream("claude", ["--version"]);
  assert.equal(result.status, null);
  assert.match(result.refused, /not a program that calmer runs/);
});

test("a client in the temp folder or at a relative path is not on the path that the child gets", (t) => {
  const planted = tmpDir(t, "planted-");
  const { exec, calls } = session(t, { env: { PATH: `${planted}:relative/bin:/usr/bin` } });
  exec.run("claude", ["--version"]);
  assert.equal(calls[0].options.env.PATH, "/usr/bin");
});
