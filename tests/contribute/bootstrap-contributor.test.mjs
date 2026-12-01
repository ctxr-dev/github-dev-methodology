import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { bootstrapProblems, installCommand, main } from "../tools/dev/bootstrap.mjs";
import { fakeBin, git, makeRepo } from "../gate/helpers.mjs";

const NODE = "22.22.3";
const SKILLS_LOCK = { name: "skills-tool", lockfileVersion: 3, packages: {} };

function noGh() {
  const calls = [];
  return { calls, gh: (args) => { calls.push(args); return { status: 1, stdout: "", stderr: "must not be called" }; } };
}

function setUp({ withSkills = false } = {}) {
  const extra = withSkills ? { "tests/tools/skills/package.json": "{}\n", "tests/tools/skills/package-lock.json": `${JSON.stringify(SKILLS_LOCK)}\n` } : {};
  const repo = makeRepo({ extra });
  const env = { GATE_ACCOUNT_HOME: repo.account, GH_CONFIG_DIR: "/agent/gh", HOME: "/home/dev" };
  return { repo, env };
}

function managedClone(repo) {
  const target = join(repo.account, ".calmer", "clones", "github.com", "ctxr-dev", "gate-fixture");
  mkdirSync(dirname(target), { recursive: true });
  git(repo.base, "clone", "-q", repo.root, target);
  git(target, "config", "remote.origin.url", "https://github.com/ctxr-dev/gate-fixture.git");
  git(target, "config", "core.hooksPath", join(target, ".githooks"));
  return target;
}

function installOpenSpec(repo) {
  const tool = join(repo.state, "tools", "openspec");
  fakeBin(join(tool, "node_modules", ".bin"), "openspec");
  copyFileSync(join(repo.root, "tests", "tools", "openspec", "package-lock.json"), join(tool, "package-lock.json"));
}

test("a contributor's clone with OpenSpec installed passes with no token read", () => {
  const { repo, env } = setUp();
  installOpenSpec(repo);
  const { gh, calls } = noGh();
  assert.deepEqual(bootstrapProblems({ cwd: managedClone(repo), env, nodeVersion: NODE, gh }), []);
  assert.equal(calls.length, 0);
});

test("a missing OpenSpec prints the pinned install command, tells the agent to ask first and installs nothing", () => {
  const { repo, env } = setUp();
  const clone = managedClone(repo);
  const problems = bootstrapProblems({ cwd: clone, env, nodeVersion: NODE, gh: noGh().gh });
  const command = installCommand("openspec", join(repo.state, "tools", "openspec"));
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes(command));
  assert.match(problems[0], /ask the user/i);
  assert.equal(existsSync(join(repo.state, "tools", "openspec")), false);
});

test("a contributor is not asked for the skills tool, which only maintainers use", () => {
  const { repo, env } = setUp({ withSkills: true });
  installOpenSpec(repo);
  const problems = bootstrapProblems({ cwd: managedClone(repo), env, nodeVersion: NODE, gh: noGh().gh });
  assert.deepEqual(problems, []);
});

test("a maintainer's checkout is still asked for every dev tool in the plain wording", () => {
  const { repo, env } = setUp({ withSkills: true });
  const { gh } = noGh();
  const problems = bootstrapProblems({ cwd: repo.root, env, nodeVersion: NODE, gh });
  const tools = problems.filter((line) => /not the copy installed from the lockfile/.test(line));
  assert.equal(tools.length, 2);
  for (const line of tools) assert.doesNotMatch(line, /ask the user/i);
});

test("a contributor's clone still checks the hook path and the Node floor", () => {
  const { repo, env } = setUp();
  installOpenSpec(repo);
  const clone = managedClone(repo);
  git(clone, "config", "--unset", "core.hooksPath");
  const problems = bootstrapProblems({ cwd: clone, env, nodeVersion: "20.0.0", gh: noGh().gh });
  assert.equal(problems.some((line) => /core\.hooksPath/.test(line)), true);
  assert.equal(problems.some((line) => /Node 20\.0\.0 is below/.test(line)), true);
});

test("--check in a contributor's clone prints the command on its own line, exits 1 and writes nothing", async () => {
  const { repo, env } = setUp();
  const clone = managedClone(repo);
  const io = bufferIo({ env, cwd: clone });
  assert.equal(await main(["--check"], io, { nodeVersion: NODE, gh: noGh().gh }), 1);
  assert.ok(io.stderr().includes(installCommand("openspec", join(repo.state, "tools", "openspec"))));
  assert.equal(existsSync(join(repo.state, "tools", "openspec")), false);
});
