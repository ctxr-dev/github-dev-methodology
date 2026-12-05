import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveState } from "../../plugins/calmer/skills/calmer/scripts/clients/state.mjs";
import { GLOBAL_STAMP, ORG_STAMP, REPO_STAMP, globalFile, layerDoc, orgFile, repoFile, world, write } from "./lib/world.mjs";

const stateOf = (ctx) => resolveState({ home: ctx.home, cwd: ctx.cwd, ports: { identity: ctx.identity, atomic: ctx.atomic, exec: ctx.exec } });

const FOUR = ["push", "pr", "merge", "auto_merge"];
const fourOf = (permissions) => Object.fromEntries(FOUR.filter((key) => Object.hasOwn(permissions, key)).map((key) => [key, permissions[key]]));

test("a repository that is not set up gets the four global locks, with scoped read as ask", (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "permissions.push": "scoped", "permissions.pr": "never", "permissions.merge": "ask", "permissions.auto_merge": "scoped" }));
  const state = stateOf(ctx);
  assert.equal(state.setUp, false);
  assert.deepEqual(fourOf(state.permissions), { push: "ask", pr: "never", merge: "ask", auto_merge: "ask" });
});

test("a lock with no entry in the global file does not count in a repository that is not set up", (t) => {
  const ctx = world(t);
  assert.deepEqual(stateOf(ctx).permissions, {});
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "permissions.merge": "never" }));
  assert.deepEqual(stateOf(ctx).permissions, { merge: "never" });
});

test("an organization lock never reaches a repository that is not set up", (t) => {
  const ctx = world(t);
  write(orgFile(ctx.home), layerDoc(ORG_STAMP, { "permissions.pr": "never" }));
  assert.deepEqual(stateOf(ctx).permissions, {});
});

test("an activated repository keeps all five locks", (t) => {
  const ctx = world(t);
  write(repoFile(ctx.home), layerDoc(REPO_STAMP, {}, { active: true }));
  const state = stateOf(ctx);
  assert.equal(state.setUp, true);
  assert.deepEqual(Object.keys(state.permissions), ["commit", "push", "pr", "merge", "auto_merge"]);
});

test("a repository that is not set up never gets a commit lock from the global file", (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "permissions.commit": "never", "permissions.merge": "never" }));
  assert.deepEqual(stateOf(ctx).permissions, { merge: "never" });
});
