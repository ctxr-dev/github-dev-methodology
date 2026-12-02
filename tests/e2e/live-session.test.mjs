import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openShim } from "../../e2e/live/session.mjs";
import { SANDBOX_REPO, startupControl } from "../../tests/helpers/live-guard.mjs";

function fakeGhDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-live-fake-gh-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "gh"), '#!/bin/sh\necho "fake gh $*"\n');
  chmodSync(join(dir, "gh"), 0o755);
  return dir;
}

test("the guarded gh aborts a read of a foreign repository itself, passes a sandbox read to gh and logs both", (t) => {
  const session = openShim({ env: { PATH: fakeGhDir(t) } });
  t.after(() => session.close());
  assert.deepEqual(startupControl(session.runGh), { ok: true, exit: 0 });
  const read = session.runGh(["api", `repos/${SANDBOX_REPO}`]);
  assert.equal(read.status, 0);
  assert.equal(read.stdout.trim(), `fake gh api repos/${SANDBOX_REPO}`);
  assert.deepEqual(session.decisions().map((call) => call.decision), ["abort", "allow"]);
});

test("a gh that the guard does not know ends in a problem, with no guard built", () => {
  assert.match(openShim({ env: { PATH: "" } }).problem, /gh is not on PATH/);
});
