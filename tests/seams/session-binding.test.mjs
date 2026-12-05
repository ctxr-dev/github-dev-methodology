import assert from "node:assert/strict";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { answers, exits, ok } from "../../e2e/scenarios/lib/cli.mjs";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";
import { buildPreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";

const NEEDS_USER = 4;
const LOCK = ["config", "set", "--scope", "global", "permissions.merge", "scoped", "--json"];
const as = (session) => ({ extra: { CLAUDE_CODE_SESSION_ID: session } });
const previewOf = (result) => JSON.parse(result.stdout).data.preview;

test("config set of a lock through the real command binds the preview to the session that the client gives", (t) => {
  const world = createWorld(t);
  const preview = previewOf(exits(world.calmer(LOCK, as("s1")), NEEDS_USER, "lock preview"));
  assert.equal(preview.bound.session, "s1");
});

test("a lock preview from one session is refused in another session and applies in its own", (t) => {
  const world = createWorld(t);
  const { id } = previewOf(exits(world.calmer(LOCK, as("s1")), NEEDS_USER, "lock preview"));
  const refused = exits(world.calmer(["config", "set", "--apply", id], as("s2")), 1, "apply in another session");
  assert.match(refused.stdout + refused.stderr, /refused \(session\)/);
  ok(world.calmer(["config", "set", "--apply", id], as("s1")), "apply in the same session");
});

test("where no client gives a session the preview is bound to none and applies from any shell", (t) => {
  const world = createWorld(t);
  const { id, bound } = previewOf(exits(world.calmer(LOCK), NEEDS_USER, "lock preview"));
  assert.equal(bound.session, null);
  ok(world.calmer(["config", "set", "--apply", id], as("s9")), "apply from a session");
});

test("the lock preview of init through the real command is bound to the session too", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  const card = answers(["Q5.0", "balanced"]);
  const preview = previewOf(exits(world.calmer(["init", "--answers", card, "--json"], { cwd: repo.dir, ...as("s1") }), NEEDS_USER, "init preview"));
  assert.equal(preview.bound.session, "s1");
  const refused = exits(world.calmer(["init", "--apply", preview.id], { cwd: repo.dir, ...as("s2") }), 1, "init apply in another session");
  assert.match(refused.stdout + refused.stderr, /refused \(session\)/);
});

test("a subagent session record binds the preview to the root session id", async () => {
  const touches = [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }];
  const bound = async (session) => (await buildPreview({ kind: "config-change", touches, repo: "r", session, home: tmpdir(), now: 0, mask: (text) => text })).bound.session;
  assert.equal(await bound({ id: "sub-1", parentId: "root-1" }), "root-1");
  assert.equal(await bound({ id: "main-1", parentId: null }), "main-1");
  assert.equal(await bound("plain"), "plain");
  assert.equal(await bound(null), null);
});
