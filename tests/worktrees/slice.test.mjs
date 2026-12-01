import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { clientRootChecks, snippetsFor, worktreesLeasesChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/worktrees-leases.mjs";
import { foreignTable, loadForeignRoots, resolveRoots } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/foreign.mjs";
import { REPO_ROOT, SCRIPTS_DIR } from "../seams/lib/tmp.mjs";

test("the release check of this slice passes on the repository", async () => {
  for (const check of checks) assert.deepEqual(await check.run(REPO_ROOT), [], check.name);
});

test("the five commands exist and there is no handoff command", () => {
  const names = readdirSync(join(SCRIPTS_DIR, "commands"));
  for (const name of ["work", "release", "adopt", "cleanup", "worktrees"]) assert.ok(names.includes(`${name}.mjs`), name);
  assert.equal(names.some((name) => name.startsWith("handoff")), false);
});

test("the foreign roots file names the three client roots and nothing else", () => {
  const roots = loadForeignRoots();
  assert.deepEqual(roots.map((root) => root.owner), ["claude", "codex", "omp"]);
  const resolved = resolveRoots({ roots, repoRoot: "/r", accountHome: "/h", env: { CODEX_HOME: "/c" } });
  assert.deepEqual(resolved.map((root) => root.dir), ["/r/.claude/worktrees", "/c/worktrees", "/h/.omp/wt"]);
  assert.deepEqual(foreignTable({ registered: [], leasedPaths: [], mainRoot: "/r", roots: [{ owner: "x", dir: "/nonexistent-root" }] }), []);
});

test("doctor warns when a client root points at the calmer root and prints per-repo snippets only", () => {
  const home = "/home/u/.calmer";
  const warned = clientRootChecks({ home, env: { OMP_WORKTREE_DIR: `${home}/worktrees` } });
  assert.equal(warned[0].level, "warn");
  assert.match(warned[0].message, /OMP_WORKTREE_DIR/);
  assert.equal(clientRootChecks({ home, env: {}, ompBase: "/other", codexRoot: null })[0].level, "ok");
  const snippets = snippetsFor({ home, identity: { host: "github.com", owner: "acme", repo: "widgets" } });
  assert.equal(snippets.codex, 'writable_roots = ["/home/u/.calmer/worktrees/github.com/acme/widgets"]');
  assert.deepEqual(JSON.parse(snippets.claude), { permissions: { additionalDirectories: [snippets.dir] } });
  assert.equal(snippets.codex.includes(`"${home}/worktrees"`), false);
  assert.ok(worktreesLeasesChecks({ home, repository: null, identity: { host: "github.com", owner: "acme", repo: "widgets" } }).some((item) => item.id === "client-snippets"));
});
