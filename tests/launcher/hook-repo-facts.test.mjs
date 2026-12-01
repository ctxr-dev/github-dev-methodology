import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { repositoryHoldsPin } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-repo.mjs";
import { ASK_ANSWER, CLIENTS, hookWorld, judge } from "./lib/hook-world.mjs";

const OUTSIDE_CODE = Object.freeze(["gh pr checkout 42", "git fetch origin refs/pull/42/head", "git checkout FETCH_HEAD"]);
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

function pin(root) {
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "pin.json"), "{}\n");
}

for (const { client, session } of CLIENTS) {
  for (const call of OUTSIDE_CODE) {
    test(`"${call}" asks in a leased worktree of a repository that holds openspec/pin.json on ${client}`, async (t) => {
      const world = await hookWorld(t, { session });
      pin(world.worktree);
      const answer = await judge(world, client, call);
      assert.equal(answer.d, ASK_ANSWER[client], answer.r);
      assert.equal(ruleOf(answer), "outside-code");
    });

    test(`"${call}" asks in a leased worktree when only the main checkout holds the pin on ${client}`, async (t) => {
      const world = await hookWorld(t, { session });
      pin(world.main);
      const answer = await judge(world, client, call);
      assert.equal(answer.d, ASK_ANSWER[client], answer.r);
      assert.equal(ruleOf(answer), "outside-code");
    });

    test(`"${call}" passes in a repository without openspec/pin.json on ${client}`, async (t) => {
      const world = await hookWorld(t, { session });
      assert.deepEqual(await judge(world, client, call), { d: "allow" });
    });
  }

  test(`a near miss passes in a repository that holds openspec/pin.json on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    pin(world.worktree);
    for (const call of ["git fetch origin main", "gh pr view 42"]) assert.deepEqual(await judge(world, client, call), { d: "allow" }, call);
  });
}

const checkout = (t, { pinned = false } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "calmer-repo-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".git"));
  if (pinned) pin(root);
  return root;
};

test("a folder that is not in a repository does not hold the pin", (t) => {
  const bare = mkdtempSync(join(tmpdir(), "calmer-bare-"));
  t.after(() => rmSync(bare, { recursive: true, force: true }));
  assert.equal(repositoryHoldsPin(bare), false);
});

test("a checkout holds the pin from any folder below its root", (t) => {
  const root = checkout(t, { pinned: true });
  mkdirSync(join(root, "a", "b"), { recursive: true });
  assert.equal(repositoryHoldsPin(root), true);
  assert.equal(repositoryHoldsPin(join(root, "a", "b")), true);
});

test("a checkout without the pin file, or with a folder of that name, does not hold it", (t) => {
  const root = checkout(t);
  assert.equal(repositoryHoldsPin(root), false);
  mkdirSync(join(root, "openspec", "pin.json"), { recursive: true });
  assert.equal(repositoryHoldsPin(root), false);
});

test("a linked work tree holds the pin when its main checkout does", (t) => {
  const main = checkout(t, { pinned: true });
  const gitDir = join(main, ".git", "worktrees", "wt");
  mkdirSync(gitDir, { recursive: true });
  writeFileSync(join(gitDir, "commondir"), "../..\n");
  const linked = mkdtempSync(join(tmpdir(), "calmer-linked-"));
  t.after(() => rmSync(linked, { recursive: true, force: true }));
  writeFileSync(join(linked, ".git"), `gitdir: ${gitDir}\n`);
  assert.equal(repositoryHoldsPin(linked), true);
  rmSync(join(main, "openspec"), { recursive: true });
  assert.equal(repositoryHoldsPin(linked), false);
});

test("a .git file that names no common folder counts only its own root", (t) => {
  const root = mkdtempSync(join(tmpdir(), "calmer-module-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".git"), "gitdir: ../elsewhere\n");
  assert.equal(repositoryHoldsPin(root), false);
  pin(root);
  assert.equal(repositoryHoldsPin(root), true);
  writeFileSync(join(root, ".git"), "not a pointer\n");
  assert.equal(repositoryHoldsPin(root), true);
});

test("an unknown folder or a folder that cannot be read holds the pin, so the outside-code ask stays on", (t) => {
  for (const unknown of [null, undefined, ""]) assert.equal(repositoryHoldsPin(unknown), true, String(unknown));
  if (process.getuid?.() === 0) return;
  const root = checkout(t);
  mkdirSync(join(root, "openspec"));
  chmodSync(join(root, "openspec"), 0o000);
  try {
    assert.equal(repositoryHoldsPin(root), true);
  } finally {
    chmodSync(join(root, "openspec"), 0o755);
  }
});
