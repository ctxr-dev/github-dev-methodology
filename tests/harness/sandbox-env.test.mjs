import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { calmerHome, readSentinel } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";
import { emptyWorld } from "../helpers/fake-gh/world.mjs";
import { CONFIG_VARIABLES, REFUSED_VARIABLES, buildEnvironment, createSandbox } from "../helpers/sandbox-env.mjs";

const PARENT = { GH_TOKEN: "SEED-parent-gh-token", GITHUB_TOKEN: "SEED-parent-github-token", GH_HOST: "example.invalid", CALMER_HOME: "/parent/home", HOME: "/parent", SECRET_X: "kept-out" };
const loggedOut = (t) => createFakeGh(t, { world: emptyWorld() });

test("the parent token does not leak and every configuration variable names a temp path", (t) => {
  const fake = loggedOut(t);
  const sandbox = createSandbox(t, { parentEnv: PARENT, pathDirs: [fake.binDir], extraEnv: fake.env });
  for (const name of REFUSED_VARIABLES) assert.equal(sandbox.env[name], undefined, name);
  assert.deepEqual(sandbox.dropped.sort(), ["CALMER_HOME", "GH_HOST", "GH_TOKEN", "GITHUB_TOKEN"]);
  assert.equal(sandbox.env.SECRET_X, undefined);
  for (const name of CONFIG_VARIABLES) assert.ok(sandbox.env[name].startsWith(`${sandbox.root}/`), `${name}=${sandbox.env[name]}`);
  assert.equal(sandbox.env.GIT_CONFIG_NOSYSTEM, "1");
  assert.ok(realpathSync(sandbox.root).startsWith(realpathSync(tmpdir())));
});

test("a refused variable cannot be given to the sandbox by the caller", () => {
  const root = mkdtempSync(join(tmpdir(), "sandbox-refuse-"));
  try {
    for (const name of REFUSED_VARIABLES) assert.throws(() => buildEnvironment({ root, extra: { [name]: "x" } }), new RegExp(`${name} cannot be given`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the client configuration folders and the git configuration exist inside the temp home", (t) => {
  const sandbox = createSandbox(t, { pathDirs: [loggedOut(t).binDir], extraEnv: loggedOut(t).env });
  for (const dir of [sandbox.env.CLAUDE_CONFIG_DIR, sandbox.env.CODEX_HOME, sandbox.env.PI_CODING_AGENT_DIR, sandbox.env.GH_CONFIG_DIR]) assert.ok(existsSync(dir), dir);
  assert.match(readFileSync(sandbox.env.GIT_CONFIG_GLOBAL, "utf8"), /defaultBranch = main/);
  assert.equal(sandbox.git(["config", "--global", "user.name"]).stdout.trim(), "Sandbox");
});

test("the account folder is a second temp folder with the sentinel naming a temp Calmer home inside it", (t) => {
  const sandbox = createSandbox(t, { runPreflight: false });
  assert.notEqual(sandbox.account, sandbox.env.HOME);
  assert.ok(!sandbox.account.startsWith(sandbox.root));
  assert.notEqual(sandbox.account, userInfo().homedir);
  assert.equal(readFileSync(sandbox.sentinel, "utf8"), `${sandbox.calmerHome}\n`);
  assert.ok(sandbox.calmerHome.startsWith(`${sandbox.account}/`) && existsSync(sandbox.calmerHome));
  assert.deepEqual([readSentinel(sandbox.account).state, calmerHome(sandbox.account)], ["ok", sandbox.calmerHome]);
});

test("HOME does not choose the sentinel: a call that is given the account folder reads that sentinel", (t) => {
  const sandbox = createSandbox(t, { runPreflight: false });
  const decoy = mkdtempSync(join(tmpdir(), "sandbox-decoy-"));
  t.after(() => rmSync(decoy, { recursive: true, force: true }));
  writeFileSync(join(decoy, ".calmer.configured"), "/decoy/home\n");
  const saved = process.env.HOME;
  process.env.HOME = decoy;
  try {
    assert.equal(calmerHome(sandbox.account), sandbox.calmerHome);
    assert.equal(readSentinel(sandbox.account).path, sandbox.sentinel);
  } finally {
    process.env.HOME = saved;
  }
});

test("an unconfigured account has no sentinel and no Calmer home", (t) => {
  const sandbox = createSandbox(t, { configured: false, runPreflight: false });
  assert.deepEqual([existsSync(sandbox.sentinel), existsSync(sandbox.calmerHome)], [false, false]);
  assert.equal(readSentinel(sandbox.account).state, "missing");
});

test("a bare origin takes pushes through a sandbox-only insteadOf and refuses a forced push", (t) => {
  const sandbox = createSandbox(t, { runPreflight: false });
  const origin = sandbox.addOrigin("acme/widgets");
  assert.equal(origin.url, "https://github.com/acme/widgets.git");
  const work = join(sandbox.root, "work");
  sandbox.git(["init", "-q", work]);
  sandbox.git(["remote", "add", "origin", origin.url], { cwd: work });
  sandbox.git(["commit", "-q", "--allow-empty", "-m", "one"], { cwd: work });
  assert.equal(sandbox.git(["push", "-q", "origin", "main"], { cwd: work }).status, 0);
  assert.match(sandbox.git(["ls-remote", origin.url], { cwd: work }).stdout, /refs\/heads\/main/);
  assert.match(sandbox.git(["--git-dir", origin.path, "rev-parse", "main"]).stdout, /^[0-9a-f]{40}\n$/);
  sandbox.git(["commit", "-q", "--amend", "--allow-empty", "-m", "rewritten"], { cwd: work });
  const forced = sandbox.git(["push", "-q", "--force", "origin", "main"], { cwd: work });
  assert.notEqual(forced.status, 0);
  assert.match(forced.stderr, /non-fast-forward|denyNonFastForwards|rejected/);
});

test("the pre-flight fails the run when gh auth status succeeds inside the sandbox and passes when it fails or gh is absent", (t) => {
  const loggedIn = createFakeGh(t, { world: seedWorld() });
  assert.throws(() => createSandbox(t, { pathDirs: [loggedIn.binDir], extraEnv: loggedIn.env }), /pre-flight failed: gh auth status succeeds inside the sandbox/);
  const out = loggedOut(t);
  const sandbox = createSandbox(t, { pathDirs: [out.binDir], extraEnv: out.env });
  assert.deepEqual(sandbox.preflightResult, { ran: true, status: 1 });
  const bare = createSandbox(t, { runPreflight: false });
  bare.env.PATH = "/nonexistent";
  assert.equal(bare.preflight().ran, false);
});
