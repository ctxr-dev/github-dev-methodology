import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches } from "./lib/hardening-kit.mjs";

const writeTool = (path) => ({ tool: "Write", path });
const writes = (paths) => paths.flatMap((path) => [writeTool(path), { tool: "Edit", path }, `tee ${path}`, `cp /tmp/x ${path}`]);
const LINKED = { ...SOLO, facts: { gitDirs: ["/h/main/.git/worktrees/w1", "/h/main/.git"] } };

test("R2-AU-15: the hooks, HEAD and config of a submodule git directory ask, whatever the depth", async () => {
  const asks = writes([
    "/h/work/repo/.git/modules/sub/hooks/post-commit",
    "/h/work/repo/.git/modules/sub/hooks/pre-push",
    "/h/work/repo/.git/modules/sub/HEAD",
    "/h/work/repo/.git/modules/sub/config",
    "/h/work/repo/.git/modules/a/modules/b/hooks/post-commit",
    "/h/work/repo/.git/modules/a/modules/b/config"
  ]);
  assert.deepEqual(await mismatches(asks, "ask", SOLO), []);
  assert.deepEqual(await mismatches(writes(["/h/main/.git/modules/sub/hooks/pre-push", "/h/main/.git/modules/sub/config"]), "ask", LINKED), []);
});

test("R2-AU-15: reading a submodule git directory and writing its other files stay quiet", async () => {
  const quiet = ["cat /h/work/repo/.git/modules/sub/hooks/pre-push", "cat /h/work/repo/.git/modules/sub/config", "tee /h/work/repo/.git/modules/sub/description", "tee /h/work/repo/.git/modules/sub/info/exclude", "tee /h/work/repo/.git/modules/sub/hooks-notes.txt"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});
