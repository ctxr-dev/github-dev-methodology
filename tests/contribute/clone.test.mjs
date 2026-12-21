import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { UPSTREAM_URL, cloneDir } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { NO_PUSH_URL, contributionBranch, ensureRepoLayer, assertNoreply, prepareClone } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/clone.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";

const NOREPLY = "7+alice@users.noreply.github.com";
const USER_REPO = "https://github.com/acme/private-app.git";

function setUp(t) {
  const world = makeEnv(t, { origin: USER_REPO });
  const exec = createExec({
    home: world.home,
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${world.bare}.insteadOf`, GIT_CONFIG_VALUE_0: UPSTREAM_URL },
  });
  return { ...world, exec, git: createGit({ exec }) };
}

const configOf = (path, key) => plainGit(path, "config", "--local", "--get", key);

test("the noreply address is id plus login at the GitHub noreply host", () => {
  assert.equal(assertNoreply(NOREPLY), NOREPLY);
});

test("an account id that is not a number is refused", () => {
  for (const bad of ["alice@example.com", "MDQ6VXNlcjE=+alice@users.noreply.github.com", "7+bad login@users.noreply.github.com", "7+alice@users.noreply.github.com\nx"]) assert.throws(() => assertNoreply(bad), /noreply/);
});

test("the branch of a contribution follows its key", () => {
  assert.equal(contributionBranch("FIX-3"), "fix/fix-3");
  assert.equal(contributionBranch("42"), "fix/issue-42");
});

test("a managed clone is a normal clone with the upstream as a read-only origin and the noreply identity", (t) => {
  const { home, git } = setUp(t);
  const made = prepareClone({ git, home, noreply: NOREPLY });
  assert.deepEqual({ ok: made.ok, created: made.created, path: made.path }, { ok: true, created: true, path: cloneDir(home) });
  assert.equal(plainGit(made.path, "rev-parse", "--is-bare-repository"), "false");
  assert.equal(configOf(made.path, "remote.origin.url"), UPSTREAM_URL);
  assert.notEqual(configOf(made.path, "remote.origin.pushurl"), UPSTREAM_URL);
  assert.equal(configOf(made.path, "user.name"), "7+alice@users.noreply.github.com");
  assert.equal(configOf(made.path, "user.email"), "7+alice@users.noreply.github.com");
  assert.equal(configOf(made.path, "commit.gpgsign"), "false");
  assert.equal(configOf(made.path, "tag.gpgsign"), "false");
  assert.match(plainGit(made.path, "rev-parse", "--verify", "origin/main"), /^[0-9a-f]{40}$/);
});

test("a second start reuses the clone and keeps one identity", (t) => {
  const { home, git } = setUp(t);
  prepareClone({ git, home, noreply: NOREPLY });
  const again = prepareClone({ git, home, noreply: NOREPLY });
  assert.equal(again.created, false);
  assert.equal(plainGit(again.path, "config", "--local", "--get-all", "user.email").split("\n").length, 1);
});

test("the session repository is never touched by a start", (t) => {
  const { home, git, repo } = setUp(t);
  const before = readFileSync(join(repo, ".git", "config"), "utf8");
  prepareClone({ git, home, noreply: NOREPLY });
  assert.equal(readFileSync(join(repo, ".git", "config"), "utf8"), before);
});

test("a clone path whose origin is the upstream is used as it is", (t) => {
  const { home, git, base, exec } = setUp(t);
  const own = join(base, "my-clone");
  assert.equal(exec.run("git", ["clone", "-q", UPSTREAM_URL, own], { cwd: base }).status, 0);
  const exact = prepareClone({ git, home, noreply: NOREPLY, clonePath: own });
  assert.deepEqual({ ok: exact.ok, created: exact.created, path: exact.path }, { ok: true, created: false, path: own });
  assert.equal(configOf(own, "user.email"), "7+alice@users.noreply.github.com");
  assert.equal(existsSync(cloneDir(home)), false);
});

test("a clone path with another origin is refused and nothing is written", (t) => {
  const { home, git, repo } = setUp(t);
  const before = readFileSync(join(repo, ".git", "config"), "utf8");
  const refused = prepareClone({ git, home, noreply: NOREPLY, clonePath: repo });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /origin/);
  assert.equal(readFileSync(join(repo, ".git", "config"), "utf8"), before);
  assert.equal(existsSync(join(home, "clones")), false);
});

test("a clone path that is not a clone is refused", (t) => {
  const { home, git, base } = setUp(t);
  const empty = join(base, "empty");
  mkdirSync(empty);
  assert.equal(prepareClone({ git, home, noreply: NOREPLY, clonePath: empty }).ok, false);
  assert.equal(prepareClone({ git, home, noreply: NOREPLY, clonePath: join(base, "missing") }).ok, false);
});

test("a folder at the default place that is not the upstream clone is refused", (t) => {
  const { home, git } = setUp(t);
  mkdirSync(cloneDir(home), { recursive: true });
  writeFileSync(join(cloneDir(home), "note.txt"), "mine");
  const refused = prepareClone({ git, home, noreply: NOREPLY });
  assert.equal(refused.ok, false);
  assert.equal(readFileSync(join(cloneDir(home), "note.txt"), "utf8"), "mine");
});

test("the repo layer with the oss-tracking profile is written only when missing", async (t) => {
  const { home, atomic } = setUp(t);
  const layer = join(home, "repos", "github.com", "ctxr-dev", "calmer", "config.json");
  assert.deepEqual(await ensureRepoLayer({ atomic, home }), { written: true });
  const first = JSON.parse(readFileSync(layer, "utf8"));
  assert.equal(first.set.profile, "oss-tracking");
  assert.equal(first.active, true);
  writeFileSync(layer, `${JSON.stringify({ ...first, set: { profile: "flow" } })}\n`);
  assert.deepEqual(await ensureRepoLayer({ atomic, home }), { written: false });
  assert.equal(JSON.parse(readFileSync(layer, "utf8")).set.profile, "flow");
});

test("a global config that turns signing on still gives an unsigned commit with the noreply identity in a managed clone", (t) => {
  const { home, git } = setUp(t);
  const made = prepareClone({ git, home, noreply: NOREPLY });
  const signing = join(home, "signing.gitconfig");
  writeFileSync(signing, "[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = /nonexistent/gpg\n");
  const env = { ...process.env, GIT_CONFIG_GLOBAL: signing, GIT_CONFIG_NOSYSTEM: "1" };
  const committed = spawnSync("git", ["-C", made.path, "commit", "--allow-empty", "-q", "-m", "x"], { encoding: "utf8", env });
  assert.equal(committed.status, 0, committed.stderr);
  const logged = spawnSync("git", ["-C", made.path, "log", "-1", "--format=%G?%n%ae%n%ce"], { encoding: "utf8", env });
  assert.deepEqual(logged.stdout.trim().split("\n"), ["N", NOREPLY, NOREPLY]);
});

const FORMER_NAME = ["github", "dev", "methodology"].join("-");

function cloneOfUpstream(t, label) {
  const world = setUp(t);
  const own = join(world.base, label);
  assert.equal(world.exec.run("git", ["clone", "-q", UPSTREAM_URL, own], { cwd: world.base }).status, 0);
  return { ...world, own };
}

test("a clone whose origin is the upstream under another spelling or its former name is used as the clone of the upstream", (t) => {
  const { home, git, own } = cloneOfUpstream(t, "spelled-clone");
  for (const origin of [`https://github.com/ctxr-dev/${FORMER_NAME}.git`, `git@github.com:ctxr-dev/${FORMER_NAME}.git`, "https://www.github.com/ctxr-dev/calmer.git", "https://github.com/CTXR-DEV/Calmer"]) {
    plainGit(own, "config", "--local", "remote.origin.url", origin);
    const made = prepareClone({ git, home, noreply: NOREPLY, clonePath: own });
    assert.deepEqual({ origin, ok: made.ok, created: made.created }, { origin, ok: true, created: false });
    assert.equal(configOf(own, "remote.origin.pushurl"), NO_PUSH_URL);
  }
});

test("a clone whose origin only looks like the upstream is refused", (t) => {
  const { home, git, own } = cloneOfUpstream(t, "lookalike-clone");
  for (const origin of ["https://github.com/ctxr-dev/calmer-tools.git", "https://github.com/acme/calmer.git", "https://example.com/ctxr-dev/calmer.git", `https://github.com/acme/${FORMER_NAME}.git`]) {
    plainGit(own, "config", "--local", "remote.origin.url", origin);
    const refused = prepareClone({ git, home, noreply: NOREPLY, clonePath: own });
    assert.deepEqual({ origin, ok: refused.ok }, { origin, ok: false });
  }
});
