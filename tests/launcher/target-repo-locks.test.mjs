import assert from "node:assert/strict";
import { dirname, relative } from "node:path";
import { test } from "node:test";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const NEVER = /setting for it is Never/;
const ASK_ANSWERS = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });

const lockForms = (main) => [
  ["gh -R after the verb", "gh pr merge 5 -R acme/widgets"],
  ["gh --repo", "gh pr merge 5 --repo acme/widgets"],
  ["gh --repo=", "gh pr merge 5 --repo=acme/widgets"],
  ["gh -R before the verb", "gh -R acme/widgets pr merge 5"],
  ["a pull request URL", "gh pr merge https://github.com/acme/widgets/pull/5"],
  ["GH_REPO", "GH_REPO=acme/widgets gh pr merge 5"],
  ["env GH_REPO", "env GH_REPO=acme/widgets gh pr merge 5"],
  ["auto-merge", "gh pr merge 5 --auto -R acme/widgets"],
  ["open a pull request", "gh pr create -R acme/widgets --title t --body b"],
  ["the REST merge endpoint", "gh api -X PUT repos/acme/widgets/pulls/5/merge"],
  ["git -C commit", `git -C ${main} commit -m x`],
  ["git -C push", `git -C ${main} push origin HEAD:refs/heads/x`],
  ["git -C twice", `git -C ${main} -C . commit -m x`],
  ["git -C inside bash -c", `bash -c 'git -C ${main} commit -m x'`],
  ["calmer merge --cwd", `calmer merge 5 --cwd ${main}`],
];

const otherDeniedForms = (main) => [
  ["git --git-dir", `git --git-dir=${main}/.git commit -m x`],
  ["git --git-dir and --work-tree", `git --git-dir ${main}/.git --work-tree ${main} commit -m x`],
  ["cd and &&", `cd ${main} && git commit -m x`],
  ["cd and ;", `cd ${main}; gh pr merge 5`],
  ["cd in a subshell", `(cd ${main} && git commit -m x)`],
  ["cd on its own line", `cd ${main}\ngit commit -m x`],
  ["pushd", `pushd ${main} && git push origin HEAD:refs/heads/x`],
];

async function assertDenied(world, forms, cwd, reason = null) {
  for (const [name, text] of forms) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, cwd);
      assert.equal(verdict.d, "deny", `${caller.client}: ${name} from ${cwd}`);
      if (reason !== null) assert.match(verdict.r, reason, `${caller.client}: ${name} from ${cwd}`);
    }
  }
}

test("every form that names a set-up repository is denied from the set-up repository itself", async (t) => {
  const world = await targetWorld(t);
  await assertDenied(world, lockForms(world.main), world.worktree, NEVER);
});

test("every form that names a set-up repository is denied from a repository that is not set up", async (t) => {
  const world = await targetWorld(t);
  await assertDenied(world, lockForms(world.main), world.other, NEVER);
});

test("every form that names a set-up repository is denied from a folder with no repository", async (t) => {
  const world = await targetWorld(t);
  await assertDenied(world, lockForms(world.main), world.plain, NEVER);
});

test("the forms that other rows already refuse stay denied from every folder", async (t) => {
  const world = await targetWorld(t);
  for (const cwd of [world.worktree, world.other, world.plain]) await assertDenied(world, otherDeniedForms(world.main), cwd);
});

test("a relative git -C is read from the folder of the call", async (t) => {
  const world = await targetWorld(t);
  await assertDenied(world, [["a parent folder", "git -C repo commit -m x"]], dirname(world.main), NEVER);
  await assertDenied(world, [["a sibling folder", `git -C ${relative(world.other, world.main)} push origin HEAD:refs/heads/x`]], world.other, NEVER);
});

test("an Ask of a set-up repository is asked on Claude and refused where a client cannot ask, from a folder with no repository", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const text of [`git -C ${world.main} commit -m x`, "gh pr merge 5 -R acme/widgets"]) {
    for (const caller of CALLERS) {
      const verdict = await judgeFrom(world, caller, text, world.plain);
      assert.equal(verdict.d, ASK_ANSWERS[caller.client], `${caller.client}: ${text}`);
    }
  }
});

test("a set-up target uses its own layer, not the layer of the session folder", async (t) => {
  const world = await targetWorld(t, { siblings: { gadgets: allLocks("ask") } });
  for (const caller of CALLERS) {
    const own = await judgeFrom(world, caller, "gh pr merge 5 -R acme/gadgets", world.worktree);
    assert.equal(own.d, ASK_ANSWERS[caller.client], caller.client);
    assert.doesNotMatch(own.r, NEVER, caller.client);
  }
  await assertDenied(world, [["the other set-up repo", "gh pr merge 5 -R acme/widgets"]], world.worktree, NEVER);
});

test("a named repository that is not set up gets only the global locks", async (t) => {
  const bare = await targetWorld(t);
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(bare, caller, "gh pr merge 5 -R someone/else", bare.worktree);
    assert.doesNotMatch(String(verdict.r ?? ""), NEVER, caller.client);
  }
  const global = await targetWorld(t, { globals: { merge: "never" } });
  await assertDenied(global, [["a global Never", "gh pr merge 5 -R someone/else"]], global.worktree, NEVER);
  await assertDenied(global, [["a global Never from no repository", "gh pr merge 5 -R someone/else"]], global.plain, NEVER);
});

test("a call that names two repositories is judged by the stricter one", async (t) => {
  const world = await targetWorld(t);
  const forms = [
    ["a URL of the set-up repository and -R of another", "gh pr merge https://github.com/acme/widgets/pull/5 -R someone/else"],
    ["-R of the set-up repository and a URL of another", "gh pr merge https://github.com/someone/else/pull/5 -R acme/widgets"],
    ["GH_REPO of another and -R of the set-up repository", "GH_REPO=someone/else gh pr merge 5 -R acme/widgets"],
  ];
  await assertDenied(world, forms, world.plain, NEVER);
});

test("a repository name is read without regard to letter case and a host prefix", async (t) => {
  const world = await targetWorld(t);
  const forms = [
    ["capitals", "gh pr merge 5 -R ACME/Widgets"],
    ["a host prefix", "gh pr merge 5 -R github.com/acme/widgets"],
    ["a URL with capitals", "gh pr merge https://GitHub.com/Acme/Widgets/pull/5"],
  ];
  await assertDenied(world, forms, world.plain, NEVER);
});

const UNREADABLE = [
  ["a variable in -C", 'git -C "$DIR" commit -m x'],
  ["a missing folder", "git -C /no/such/folder commit -m x"],
  ["a variable in -R", 'gh pr merge 5 -R "$REPO"'],
  ["a variable in GH_REPO", 'GH_REPO="$REPO" gh pr merge 5'],
];

test("a target that cannot be read is judged by the stricter of the session folder and the defaults", async (t) => {
  const world = await targetWorld(t);
  for (const cwd of [world.plain, world.other]) {
    for (const [name, text] of UNREADABLE) {
      for (const caller of CALLERS) {
        const verdict = await judgeFrom(world, caller, text, cwd);
        assert.notEqual(verdict.d, "allow", `${caller.client}: ${name} from ${cwd}`);
      }
    }
  }
});

test("a target that cannot be read is never judged looser than the session folder", async (t) => {
  const world = await targetWorld(t);
  await assertDenied(world, UNREADABLE, world.worktree);
});

test("a target that cannot be read is judged by the global lock of the session folder when that is stricter than the defaults", async (t) => {
  const world = await targetWorld(t, { globals: { push: "never" } });
  await assertDenied(world, [["a variable in -C", 'git -C "$DIR" push origin HEAD:refs/heads/x']], world.plain, NEVER);
});
