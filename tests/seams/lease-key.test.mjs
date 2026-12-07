import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { leaseChainDir } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { claimWorld } from "../worktrees/lib/claim-world.mjs";
import { IDENTITY } from "./lib/compose-world.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };

test("every spelling of one key names one lease directory, and another repository names another", () => {
  const one = leaseChainDir("/h", identity, "42");
  assert.equal(one, "/h/leases/github.com/o/r/42");
  assert.equal(leaseChainDir("/h", identity, "#42"), one);
  assert.equal(leaseChainDir("/h", identity, " #42 "), one);
  assert.equal(leaseChainDir("/h", identity, "proj2-9"), leaseChainDir("/h", identity, "PROJ2-9"));
  assert.equal(leaseChainDir("/h", identity, "proj2-9"), "/h/leases/github.com/o/r/PROJ2-9");
  assert.notEqual(leaseChainDir("/h", { ...identity, repo: "other" }, "42"), one);
});

test("a key that is not a safe path segment after canonicalisation is still refused", () => {
  for (const bad of ["", "#", " ", "../x", "a/b"]) assert.throws(() => leaseChainDir("/h", identity, bad), /not a safe path segment/, JSON.stringify(bad));
});

test("the work command given #2 and then 2 holds one lease directory and claims the issue once", async (t) => {
  const w = claimWorld(t);
  assert.equal((await w.inProcess(["work", "#2"])).exit, 0);
  assert.equal((await w.inProcess(["work", "2"])).exit, 0);
  assert.deepEqual(readdirSync(dirname(leaseChainDir(w.home, IDENTITY, "2"))), ["2"]);
  assert.equal(w.assignWrites().length, 1);
});
