import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { UPSTREAM_URL, bundleFile, cloneDir, readRecord, recordFile } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { startContribution } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/start.mjs";
import { createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { SESSION_A, git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";
import { fakeUpstream } from "./helpers/fake-port.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "../../plugins/calmer/skills/calmer");
const SOURCE = Object.freeze({ driftId: "gh@2.110.0", kind: "drift", drift: { plain: { what: "Calmer asked gh which version it is.", affects: "An old gh may not run." }, changelog: "https://github.com/cli/cli/releases" }, failing: { command: "gh --version", output: "gh version 2.110.0" } });
const USER_REPO = "https://github.com/acme/private-app.git";

function setUp(t, upstreamOptions = {}) {
  const world = makeEnv(t, { origin: USER_REPO });
  const exec = createExec({ home: world.home, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${world.bare}.insteadOf`, GIT_CONFIG_VALUE_0: UPSTREAM_URL } });
  const upstream = fakeUpstream(upstreamOptions);
  const deps = {
    home: world.home, atomic: world.atomic, exec, git: createGit({ exec }), env: {}, accountHome: join(world.base, "account"), session: SESSION_A, masker: world.masker,
    assertSendable: async () => {}, now: () => world.clock.now, who: { home: "/Users/pat", user: "patricia" }, hide: ["private-app", "acme"],
    upstream, installed: "1.0.1", manifestPath: join(SKILL, "..", "..", ".claude-plugin", "plugin.json"), client: { id: "claude" },
  };
  return { world, deps, upstream };
}

const snapshot = (repo) => ({ config: readFileSync(join(repo, ".git", "config"), "utf8"), worktrees: plainGit(repo, "worktree", "list"), refs: plainGit(repo, "for-each-ref"), status: plainGit(repo, "status", "--porcelain") });

test("start makes the clone, the repo layer, the bundle, the worktree, the lease and the record and touches nothing else", async (t) => {
  const { world, deps, upstream } = setUp(t);
  const before = snapshot(world.repo);
  const result = await startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const record = readRecord({ home: world.home, id: "FIX-1" });
  assert.deepEqual({ state: record.state, login: record.login, branch: record.branch, mode: record.mode, pull: record.pull, issue: record.issue, kind: record.kind, driftId: record.driftId }, { state: "started", login: "alice", branch: "fix/fix-1", mode: null, pull: null, issue: null, kind: "drift", driftId: "gh@2.110.0" });
  assert.equal(record.clone, cloneDir(world.home));
  assert.equal(existsSync(record.worktree), true);
  assert.equal(record.worktree.startsWith(join(world.home, "worktrees", "github.com", "ctxr-dev", "calmer")), true);
  assert.equal(plainGit(record.worktree, "rev-parse", "--abbrev-ref", "HEAD"), "fix/fix-1");
  assert.equal(JSON.parse(readFileSync(bundleFile(world.home, "FIX-1"), "utf8")).drift.what, SOURCE.drift.plain.what);
  assert.equal(JSON.parse(readFileSync(join(world.home, "repos", "github.com", "ctxr-dev", "calmer", "config.json"), "utf8")).set.profile, "oss-tracking");
  assert.match(result.lines.join("\n"), /AGENTS\.md and CONTRIBUTING\.md/);
  assert.match(result.lines.join("\n"), /calmer contribute send/);
  assert.match(result.lines.join("\n"), /do not archive the change, the maintainer does/);
  assert.deepEqual(snapshot(world.repo), before);
  assert.deepEqual(upstream.writes(), []);
  assert.deepEqual(readdirSync(join(world.home, "leases", "github.com", "ctxr-dev", "calmer")), ["FIX-1"]);
});

test("the bundle written by start holds no name of the user's repository or the user", async (t) => {
  const { world, deps } = setUp(t);
  await startContribution({ deps, key: "FIX-1", clonePath: null, source: { ...SOURCE, failing: { command: "gh --version in /Users/pat/private-app", output: "failed for acme in /Users/pat/private-app as patricia" } } });
  const text = readFileSync(bundleFile(world.home, "FIX-1"), "utf8");
  for (const leaked of ["private-app", "acme", "/Users/pat", "patricia"]) assert.equal(text.includes(leaked), false, leaked);
});

test("a second start of the same key reuses the lease and the record", async (t) => {
  const { world, deps } = setUp(t);
  await startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE });
  const again = await startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE });
  assert.equal(again.exit, 0, again.lines.join("\n"));
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).state, "started");
});

test("start without a key takes the next FIX number", async (t) => {
  const { world, deps } = setUp(t);
  await startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE });
  const second = await startContribution({ deps, key: null, clonePath: null, source: SOURCE });
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(existsSync(recordFile(world.home, "FIX-2")), true);
});

test("a clone path with another origin is refused and nothing is written", async (t) => {
  const { world, deps } = setUp(t);
  const result = await startContribution({ deps, key: "FIX-1", clonePath: world.repo, source: SOURCE });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /origin/);
  for (const name of ["clones", "contrib", "repos", "leases", "worktrees"]) assert.equal(existsSync(join(world.home, name)), false, name);
});

test("a user with write access, a newer release or pull requests closed start nothing", async (t) => {
  const cases = [{ viewer: { permission: "write" } }, { policy: { latestRelease: "v9.0.0" } }, { policy: { pullRequests: "closed" } }];
  for (const options of cases) {
    const { world, deps } = setUp(t, options);
    const result = await startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE });
    assert.equal(result.exit, 3, JSON.stringify(options));
    for (const name of ["clones", "contrib", "worktrees"]) assert.equal(existsSync(join(world.home, name)), false, name);
  }
});

test("an account with no noreply address stops the start before any clone", async (t) => {
  const { world, deps } = setUp(t, { viewer: { noreply: "alice@example.com" } });
  await assert.rejects(() => startContribution({ deps, key: "FIX-1", clonePath: null, source: SOURCE }), /noreply/);
  assert.equal(existsSync(join(world.home, "clones")), false);
});

test("a token that survives in the bundle stops the start before any bundle, worktree or record is written", async (t) => {
  const { world, deps } = setUp(t);
  const refusing = { ...deps, assertSendable: async () => { throw new Error("calmer: a token survives in the bundle"); } };
  await assert.rejects(() => startContribution({ deps: refusing, key: "FIX-1", clonePath: null, source: SOURCE }), /a token survives in the bundle/);
  assert.equal(existsSync(bundleFile(world.home, "FIX-1")), false);
  assert.equal(existsSync(recordFile(world.home, "FIX-1")), false);
  assert.equal(existsSync(join(world.home, "worktrees")), false);
});
