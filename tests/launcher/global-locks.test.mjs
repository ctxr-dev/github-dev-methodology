import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveState } from "../../plugins/calmer/skills/calmer/scripts/clients/state.mjs";
import { GLOBAL_STAMP, globalFile, layerDoc, world, write } from "../config/lib/world.mjs";

const stateOf = (ctx) => resolveState({ home: ctx.home, cwd: ctx.cwd, ports: { identity: ctx.identity, atomic: ctx.atomic, exec: ctx.exec } });

test("a repository that is not set up never gets a commit lock from the global file", (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "permissions.commit": "never", "permissions.merge": "never" }));
  assert.deepEqual(stateOf(ctx).permissions, { merge: "never" });
});
