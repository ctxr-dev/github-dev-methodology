import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leaseChainDir } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { IDENTITY, layerOf } from "../seams/lib/compose-world.mjs";
import { claimWorld } from "./lib/claim-world.mjs";
import { makeEnv } from "./lib/env.mjs";

const leaseDir = (w, key) => leaseChainDir(w.home, IDENTITY, key);
const worktreeOf = (w, key) => join(w.home, "worktrees/github.com/acme/widgets", `${key}-issue-${key}`);
const said = (result) => result.out + result.err;

test("a key whose issue has an open blocker stops work with exit 3, names the blocker and leaves no lease, worktree or assignee", async (t) => {
  const w = claimWorld(t);
  const result = await w.inProcess(["work", "3"]);
  assert.equal(result.exit, 3, said(result));
  assert.match(said(result), /claim refused: #3 is blocked by open #2/);
  assert.deepEqual(w.assignees(3), []);
  assert.equal(w.assignWrites().length, 0);
  assert.equal(existsSync(worktreeOf(w, "3")), false);
  assert.equal(existsSync(leaseDir(w, "3")), false);
  assert.doesNotMatch(readdirSync(join(w.repo, ".git")).join(" "), /worktrees/);
});

test("a free issue is assigned to the login before the lease and the worktree exist", async (t) => {
  const w = claimWorld(t);
  const result = await w.inProcess(["work", "2"]);
  assert.equal(result.exit, 0, said(result));
  assert.match(said(result), /claimed #2 for meshin-dev/);
  assert.deepEqual(w.assignees(2), ["meshin-dev"]);
  assert.match(said(result), /^lease: 2 held /m);
  assert.equal(existsSync(worktreeOf(w, "2")), true);
  assert.equal(existsSync(leaseDir(w, "2")), true);
});

test("a repeated work of a held key reuses the lease and claims nothing again", async (t) => {
  const w = claimWorld(t);
  assert.equal((await w.inProcess(["work", "2"])).exit, 0);
  const again = await w.inProcess(["work", "2"]);
  assert.equal(again.exit, 0, said(again));
  assert.equal(w.assignWrites().length, 1);
});

test("the blocker's own key is free to claim once the blocker is closed", async (t) => {
  const w = claimWorld(t);
  w.fake.update((current) => {
    current.workItems.issues["acme/widgets"].find((issue) => issue.number === 2).state = "CLOSED";
  });
  const result = await w.inProcess(["work", "3"]);
  assert.equal(result.exit, 0, said(result));
  assert.deepEqual(w.assignees(3), ["meshin-dev"]);
});

test("a branches-only profile and a profile with an external tracker never touch the tracker", async (t) => {
  for (const profile of ["branches-only", "pr-only"]) {
    const w = claimWorld(t, { layer: layerOf({ profile }) });
    const result = await w.inProcess(["work", "3", "--title", "Issue 3"]);
    assert.equal(result.exit, 0, `${profile}: ${said(result)}`);
    assert.equal(w.fake.calls().length, 0, profile);
    assert.equal(existsSync(worktreeOf(w, "3")), true, profile);
  }
});

test("a key that is not an issue number is a git-only key and is never claimed", async (t) => {
  const w = claimWorld(t);
  const result = await w.inProcess(["work", "ABC-9", "--branch", "feat/abc-9"]);
  assert.equal(result.exit, 0, said(result));
  assert.equal(w.fake.calls().length, 0);
});

test("claim.mode none skips the claim even for a blocked issue", async (t) => {
  const w = claimWorld(t, { layer: layerOf({ profile: "solo", "claim.mode": "none" }) });
  const result = await w.inProcess(["work", "3"]);
  assert.equal(result.exit, 0, said(result));
  assert.equal(w.assignWrites().length, 0);
});

test("the lease is written only after the claim answered, and a refused claim writes none", async (t) => {
  const env = makeEnv(t);
  const seen = [];
  const claims = { claim: async (number) => { seen.push([number, existsSync(env.kit().chains.dirOf(env.kit().repository.identity, "7"))]); return { ok: true, lines: ["claimed #7 for dev"] }; } };
  const kit = env.kit(undefined, { claims });
  const worked = await work(kit, { key: "7" });
  assert.equal(worked.exit, 0);
  assert.deepEqual(seen, [[7, false]]);
  assert.ok(worked.lines.includes("claimed #7 for dev"));
  const refusing = env.kit(undefined, { claims: { claim: async () => ({ ok: false, refused: "blocked", blockers: [5], lines: ["claim refused: #8 is blocked by open #5"] }) } });
  const refused = await work(refusing, { key: "8" });
  assert.deepEqual([refused.exit, refused.lines], [3, ["claim refused: #8 is blocked by open #5"]]);
  assert.equal(existsSync(refusing.chains.dirOf(refusing.repository.identity, "8")), false);
});

test("with no client around, a blocked claim is only advisory: the blocker is printed and work goes on", async (t) => {
  const w = claimWorld(t, { human: true });
  const result = await w.inProcess(["work", "3"]);
  assert.equal(result.exit, 0, said(result));
  assert.match(said(result), /advisory: #3 is blocked by open #2/);
  assert.deepEqual(w.assignees(3), ["meshin-dev"]);
  assert.equal(existsSync(leaseDir(w, "3")), true);
  assert.equal(existsSync(worktreeOf(w, "3")), true);
});

test("every client that the environment names is an agent, so its blocked claim is refused", async (t) => {
  for (const clientEnv of [{ CLAUDECODE: "1" }, { CODEX_THREAD_ID: "x-1" }, { PI_SESSION_ID: "o-1" }]) {
    const w = claimWorld(t, { clientEnv });
    const result = await w.inProcess(["work", "3"]);
    assert.equal(result.exit, 3, `${JSON.stringify(clientEnv)}: ${said(result)}`);
    assert.deepEqual(w.assignees(3), []);
  }
});
