import assert from "node:assert/strict";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { bootstrapNotices, bootstrapProblems, main, spawnGh, tokenProblems } from "../tools/dev/bootstrap.mjs";
import { fakeBin, git, makeRepo, tempDir } from "../gate/helpers.mjs";

const NODE = "22.22.3";
const AGENT = "github_pat_AgentSecret0123";
const CLASSIC = "ghp_ClassicSecret4567";
const LOGIN = "gho_LoginSecret8901";
const KEYS = "repos/ctxr-dev/gate-fixture/keys";

const answer = (status, stdout = "", stderr = "") => ({ status, stdout, stderr });
const holding = (value) => answer(0, `${value}\n`);
const NO_LOGIN = answer(1, "", "no oauth token found for github.com\n");
const REFUSED = answer(1, 'HTTP/2.0 403 Forbidden\r\nContent-Type: application/json\r\n\r\n{"message":"Resource not accessible by personal access token"}\n', "gh: Resource not accessible by personal access token (HTTP 403)\n");
const ALLOWED = answer(0, "HTTP/2.0 200 OK\r\nContent-Type: application/json\r\n\r\n[]\n");
const NOT_FOUND = answer(1, 'HTTP/2.0 404 Not Found\r\n\r\n{"message":"Not Found"}\n', "gh: Not Found (HTTP 404)\n");
const RATE_LIMITED = answer(1, 'HTTP/2.0 403 Forbidden\r\n\r\n{"message":"API rate limit exceeded for user ID 1."}\n', "gh: API rate limit exceeded (HTTP 403)\n");
const NO_STATUS = answer(1, "", "gh: connection reset\n");
const CANNOT_RUN = answer(null, "", "spawnSync gh ENOENT");
const KEYRING_FAILURE = answer(1, "", "failed to read the system keyring\n");

const login = (found, keys = REFUSED) => ({ login: found, keys });
const strict = login(holding(AGENT));
const nobody = login(NO_LOGIN);

function fakeGh({ agent, defaults }) {
  const calls = [];
  const gh = (args, { env }) => {
    calls.push({ args, env });
    const reading = env.GH_CONFIG_DIR === undefined ? defaults : agent;
    return args[0] === "auth" ? reading.login : reading.keys;
  };
  return { gh, calls };
}

function setUp() {
  const repo = makeRepo();
  const tool = join(repo.state, "tools", "openspec");
  fakeBin(join(tool, "node_modules", ".bin"), "openspec");
  copyFileSync(join(repo.root, "tests", "tools", "openspec", "package-lock.json"), join(tool, "package-lock.json"));
  return { repo, env: { GATE_ACCOUNT_HOME: repo.account, GH_CONFIG_DIR: "/agent/gh", HOME: "/home/dev" } };
}

function reads({ cwd, env, gh }) {
  return { problems: bootstrapProblems({ cwd, env, nodeVersion: NODE, gh }), notices: bootstrapNotices({ cwd, env, gh }) };
}

function readTokens(world, { repo, env } = setUp()) {
  const { gh, calls } = fakeGh(world);
  return { ...reads({ cwd: repo.root, env, gh }), calls };
}

const LIMIT = "Stated limit, not a refusal: an agent that unsets GH_CONFIG_DIR or reads the keychain reaches whatever login is there.";
const DEFAULT_FOLDER = "gh without GH_CONFIG_DIR \\(the default settings folder and the keychain\\)";

test("a fine-grained token that GitHub refuses the deploy keys list passes both reads", () => {
  const { problems, calls } = readTokens({ agent: strict, defaults: strict });
  assert.deepEqual(problems, []);
  assert.deepEqual(calls.map(({ args }) => args.join(" ")), [
    "auth token --hostname github.com",
    `api -i --hostname github.com ${KEYS}`,
    "auth token --hostname github.com",
    `api -i --hostname github.com ${KEYS}`,
  ]);
});

test("the first read keeps GH_CONFIG_DIR and the second drops only that variable", () => {
  const setup = setUp();
  const { calls } = readTokens({ agent: strict, defaults: strict }, setup);
  assert.deepEqual(calls.map(({ env }) => env.GH_CONFIG_DIR), ["/agent/gh", "/agent/gh", undefined, undefined]);
  assert.deepEqual(calls[2].env, { GATE_ACCOUNT_HOME: setup.env.GATE_ACCOUNT_HOME, HOME: "/home/dev" });
});

const ENV_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

function envTokenGh({ keychain }) {
  const calls = [];
  const gh = (args, { env }) => {
    calls.push({ args, env });
    const fromEnv = ENV_TOKENS.map((name) => env[name]).find((value) => value !== undefined);
    const reading = fromEnv !== undefined ? strict : (env.GH_CONFIG_DIR === undefined ? keychain : strict);
    return args[0] === "auth" ? (fromEnv !== undefined ? holding(fromEnv) : reading.login) : reading.keys;
  };
  return { gh, calls };
}

for (const name of ENV_TOKENS) {
  test(`a login in the keychain is not hidden behind ${name}: the second read removes it, and it is a warning`, () => {
    const { repo, env } = setUp();
    const { gh, calls } = envTokenGh({ keychain: login(holding(LOGIN)) });
    const found = reads({ cwd: repo.root, env: { ...env, [name]: AGENT }, gh });
    assert.deepEqual(found.problems, []);
    assert.equal(found.notices.length, 1);
    assert.match(found.notices[0], /^warning: gh without GH_CONFIG_DIR .* holds a login token/);
    assert.equal(ENV_TOKENS.some((variable) => calls[2].env[variable] !== undefined), false);
    assert.equal(calls[0].env[name], AGENT);
  });
}

for (const [kind, value] of [["classic", CLASSIC], ["login", LOGIN]]) {
  test(`a ${kind} token in the agent's own settings fails the first read without the Administration call`, () => {
    const { problems, calls } = readTokens({ agent: login(holding(value)), defaults: nobody });
    assert.equal(problems.length, 1);
    assert.match(problems[0], new RegExp(`^the agent's gh holds a ${kind} token, not a fine-grained one\\. Owner step: .*GH_CONFIG_DIR`));
    assert.equal(calls.filter(({ args }) => args[0] === "api").length, 0);
  });

  test(`a ${kind} token in the default settings folder or the keychain is one warning that states the limit, not a refusal`, () => {
    const { problems, notices } = readTokens({ agent: strict, defaults: login(holding(value)) });
    assert.deepEqual(problems, []);
    assert.deepEqual(notices, [`warning: gh without GH_CONFIG_DIR (the default settings folder and the keychain) holds a ${kind} token, not a fine-grained one. ${LIMIT}`]);
  });
}

test("no login in the agent's own settings fails the first read", () => {
  const { problems } = readTokens({ agent: nobody, defaults: nobody });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^the agent's gh has no login for github\.com\. Owner step: .*GH_CONFIG_DIR/);
});

test("a second read that finds no login passes without a warning, and nothing more is asked of it", () => {
  const { problems, notices, calls } = readTokens({ agent: strict, defaults: nobody });
  assert.deepEqual([problems, notices], [[], []]);
  assert.equal(calls.length, 3);
});

test("a fine-grained token that is not refused the Administration call fails in the agent's read and warns in the default read", () => {
  const strong = login(holding(AGENT), ALLOWED);
  const [first] = readTokens({ agent: strong, defaults: nobody }).problems;
  const found = readTokens({ agent: strict, defaults: strong });
  assert.match(first, /^the agent's gh holds a fine-grained token that is not refused the deploy keys list of ctxr-dev\/gate-fixture \(HTTP 200\), so it has the Administration permission\./);
  assert.deepEqual(found.problems, []);
  assert.match(found.notices[0], new RegExp(`^warning: ${DEFAULT_FOLDER} holds a fine-grained token .* \\(HTTP 200\\), so it has the Administration permission\\. ${LIMIT}$`));
});

for (const [name, keys, said] of [["not found", NOT_FOUND, "HTTP 404"], ["a rate limit", RATE_LIMITED, "HTTP 403 (rate limited)"], ["without an HTTP status", NO_STATUS, "no HTTP status"]]) {
  test(`an answer that is ${name} does not show that the token lacks the permission`, () => {
    const { problems } = readTokens({ agent: login(holding(AGENT), keys), defaults: nobody });
    assert.equal(problems.length, 1);
    assert.match(problems[0], new RegExp(`^the agent's gh holds a fine-grained token that was not shown to lack the Administration permission: the deploy keys list of ctxr-dev/gate-fixture answered ${said.replace(/[()]/g, "\\$&")}, not a refusal \\(HTTP 403\\)\\.`));
    const found = readTokens({ agent: strict, defaults: login(holding(AGENT), keys) });
    assert.deepEqual(found.problems, []);
    assert.match(found.notices[0], /^warning: gh without GH_CONFIG_DIR .* was not shown to lack the Administration permission/);
  });
}

test("a gh that cannot run or cannot read its login is a problem in the agent's read and a warning in the default read, never a pass", () => {
  for (const failing of [CANNOT_RUN, KEYRING_FAILURE]) {
    const { problems, notices } = readTokens({ agent: login(failing), defaults: login(failing) });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^the agent's gh could not be read: /);
    assert.equal(notices.length, 1);
    assert.match(notices[0], new RegExp(`^warning: ${DEFAULT_FOLDER} could not be read: .*\\. ${LIMIT}$`));
  }
});

test("a token is never printed, whatever its class", () => {
  const { problems, notices } = readTokens({ agent: login(holding(CLASSIC), ALLOWED), defaults: login(holding(LOGIN)) });
  const text = [...problems, ...notices].join("\n");
  assert.deepEqual([problems.length, notices.length], [1, 1]);
  for (const secret of [AGENT, CLASSIC, LOGIN]) assert.equal(text.includes(secret), false);
});

test("tokenProblems makes the agent's read alone and none of the default read, without the hook, Node and tool checks", () => {
  const { repo, env } = setUp();
  const { gh, calls } = fakeGh({ agent: login(holding(CLASSIC)), defaults: login(holding(LOGIN)) });
  const problems = tokenProblems({ cwd: repo.root, env, gh });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^the agent's gh holds a classic token/);
  assert.deepEqual(calls.map(({ env: read }) => read.GH_CONFIG_DIR), ["/agent/gh"]);
  const passing = fakeGh({ agent: strict, defaults: login(holding(LOGIN)) });
  assert.deepEqual(tokenProblems({ cwd: repo.root, env, gh: passing.gh }), []);
});

test("--check prints the agent's problem and the default login warning on their own lines, exits 1 and prints no token", async () => {
  const { repo, env } = setUp();
  const { gh } = fakeGh({ agent: login(holding(CLASSIC)), defaults: login(holding(LOGIN)) });
  const io = bufferIo({ env, cwd: repo.root });
  assert.equal(await main(["--check"], io, { nodeVersion: NODE, gh }), 1);
  const lines = io.stderr().trimEnd().split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^the agent's gh holds a classic token/);
  assert.match(lines[1], /^warning: gh without GH_CONFIG_DIR .* holds a login token/);
  for (const secret of [CLASSIC, LOGIN]) assert.equal((io.stdout() + io.stderr()).includes(secret), false);
});

test("--check exits 0 with one warning line when only the default login is classic or an admin login", async () => {
  const { repo, env } = setUp();
  const { gh } = fakeGh({ agent: strict, defaults: login(holding(CLASSIC)) });
  const io = bufferIo({ env, cwd: repo.root });
  assert.equal(await main(["--check"], io, { nodeVersion: NODE, gh }), 0);
  assert.equal(io.stderr(), `warning: gh without GH_CONFIG_DIR (the default settings folder and the keychain) holds a classic token, not a fine-grained one. ${LIMIT}\n`);
  assert.equal(io.stdout(), "");
});

function clone(repo, ...folders) {
  const target = join(repo.account, ".calmer", ...folders, "gate-fixture");
  mkdirSync(dirname(target), { recursive: true });
  git(repo.base, "clone", "-q", repo.root, target);
  git(target, "config", "remote.origin.url", "https://github.com/ctxr-dev/gate-fixture.git");
  return target;
}

function worktree(repo, source, folder) {
  const target = join(repo.account, ".calmer", "worktrees", "github.com", "ctxr-dev", "gate-fixture", folder);
  mkdirSync(dirname(target), { recursive: true });
  git(source, "worktree", "add", "-q", "-b", folder, target);
  return target;
}

test("in the managed clone under <calmer home>/clones, a contributor's clone, neither read is made and no warning shows", () => {
  const setup = setUp();
  const managed = clone(setup.repo, "clones", "github.com", "ctxr-dev");
  const { gh, calls } = fakeGh({ agent: login(holding(CLASSIC)), defaults: login(holding(LOGIN)) });
  const { problems, notices } = reads({ cwd: managed, env: setup.env, gh });
  assert.equal(calls.length, 0);
  assert.equal(problems.some((line) => /token|gh /.test(line)), false);
  assert.deepEqual(notices, []);
});

test("a worktree of the managed clone is a contributor's clone too", () => {
  const setup = setUp();
  const managed = clone(setup.repo, "clones", "github.com", "ctxr-dev");
  const { gh, calls } = fakeGh({ agent: login(holding(CLASSIC)), defaults: login(holding(LOGIN)) });
  reads({ cwd: worktree(setup.repo, managed, "fix-1"), env: setup.env, gh });
  assert.equal(calls.length, 0);
});

test("a worktree of the maintainer's checkout is not a contributor's clone: both reads run", () => {
  const setup = setUp();
  clone(setup.repo, "clones", "github.com", "ctxr-dev");
  const { gh, calls } = fakeGh({ agent: strict, defaults: strict });
  reads({ cwd: worktree(setup.repo, setup.repo.root, "feat-1"), env: setup.env, gh });
  assert.equal(calls.length, 4);
});

test("GIT_DIR and GIT_COMMON_DIR in the environment cannot make a maintainer's checkout a contributor's clone", (t) => {
  const setup = setUp();
  const managed = clone(setup.repo, "clones", "github.com", "ctxr-dev");
  for (const name of ["GIT_DIR", "GIT_COMMON_DIR"]) {
    process.env[name] = join(managed, ".git");
    t.after(() => delete process.env[name]);
    const { gh, calls } = fakeGh({ agent: strict, defaults: strict });
    reads({ cwd: setup.repo.root, env: setup.env, gh });
    assert.equal(calls.length, 4, name);
  }
});

test("a folder that only starts with the name clones is not under it", () => {
  const setup = setUp();
  clone(setup.repo, "clones", "github.com", "ctxr-dev");
  const lookalike = clone(setup.repo, "clones-old", "github.com", "ctxr-dev");
  const { gh, calls } = fakeGh({ agent: strict, defaults: strict });
  reads({ cwd: lookalike, env: setup.env, gh });
  assert.equal(calls.length, 4);
});

test("the default runner runs gh with the given environment and reports a missing gh as no status", () => {
  const cwd = tempDir("gh-cwd-");
  const bin = fakeBin(tempDir("gh-bin-"), "gh", 'echo "seen:$GH_CONFIG_DIR"; echo oops >&2; exit 3');
  assert.deepEqual(spawnGh(["auth", "token"], { env: { PATH: bin, GH_CONFIG_DIR: "/x" }, cwd }), { status: 3, stdout: "seen:/x\n", stderr: "oops\n" });
  const missing = spawnGh(["auth", "token"], { env: { PATH: tempDir("no-gh-") }, cwd });
  assert.equal(missing.status, null);
  assert.match(missing.stderr, /ENOENT/);
});
