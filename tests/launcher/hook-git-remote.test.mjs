import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { hookFactPorts } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-facts.mjs";
import { gitReader, strictExec } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-git.mjs";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { SESSION_A, hookWorld } from "./lib/hook-world.mjs";

const QUIET = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: QUIET, encoding: "utf8" }).trim();
const configure = (cwd, ...pairs) => {
  for (let at = 0; at < pairs.length; at += 2) git(cwd, "config", "--add", pairs[at], pairs[at + 1]);
};

function readerOf(t) {
  const env = makeEnv(t);
  return { env, reader: gitReader({ exec: strictExec(env.exec, {}), ports: {} }) };
}

test("the reader gives the fetch address of origin and the push addresses of the operand", (t) => {
  const { env, reader } = readerOf(t);
  assert.deepEqual(reader.remoteAt(env.repo, "origin"), { origin: "https://github.com/acme/widgets.git", push: ["https://github.com/acme/widgets.git"] });
});

test("the reader gives the fetch address of origin, never its push address, and the push address of the operand", (t) => {
  const { env, reader } = readerOf(t);
  configure(env.repo, "remote.origin.pushurl", "https://example.com/other/widgets.git");
  assert.deepEqual(reader.remoteAt(env.repo, "origin"), { origin: "https://github.com/acme/widgets.git", push: ["https://example.com/other/widgets.git"] });
});

test("the reader gives every push address of a remote and prefers the push address over the fetch address", (t) => {
  const { env, reader } = readerOf(t);
  configure(env.repo, "remote.mirror.url", "https://github.com/acme/widgets.git", "remote.mirror.pushurl", "https://github.com/acme/widgets.git", "remote.mirror.pushurl", "https://example.com/other/widgets.git");
  assert.deepEqual(reader.remoteAt(env.repo, "mirror").push, ["https://github.com/acme/widgets.git", "https://example.com/other/widgets.git"]);
});

test("the reader applies the url rewrite settings of git to the push address of a remote", (t) => {
  const { env, reader } = readerOf(t);
  configure(env.repo, "remote.short.url", "gh:widgets.git", "url.https://example.com/other/.insteadOf", "gh:");
  assert.deepEqual(reader.remoteAt(env.repo, "short").push, ["https://example.com/other/widgets.git"]);
});

test("the reader gives no push address for a name that is no remote, an address or an option", (t) => {
  const { env, reader } = readerOf(t);
  for (const operand of ["nowhere", "https://github.com/acme/widgets.git", "../elsewhere", "--all", "-f", ""]) assert.equal(reader.remoteAt(env.repo, operand).push, null, operand);
});

test("the reader gives no origin when the repository has none", (t) => {
  const { env, reader } = readerOf(t);
  git(env.repo, "remote", "remove", "origin");
  assert.equal(reader.remoteAt(env.repo, "origin").origin, null);
});

test("the git facts of a leased folder carry the reading of the remote that a push names", async (t) => {
  const world = await hookWorld(t);
  const ports = { account: world.env.home, home: world.env.home, exec: world.env.exec, now: () => world.env.clock.now };
  const call = { sessionId: SESSION_A.id, agentKind: SESSION_A.agentKind, parentSessionId: SESSION_A.parentId, cwd: world.worktree };
  const facts = hookFactPorts({ client: "claude", call, ports, state: {} }).gitFacts();
  const origin = git(world.main, "remote", "get-url", "origin");
  assert.equal(typeof facts.remoteReading, "function");
  assert.equal(facts.leased, true);
  assert.deepEqual(facts.remoteReading("origin"), { origin, push: [origin] });
  assert.equal(facts.remoteReading("nowhere").push, null);
});
