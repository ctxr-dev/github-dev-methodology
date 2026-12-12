import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { docsChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/docs-readme.mjs";

const BUSYBOX_PS = 'echo "ps: unrecognized option: p" >&2\nexit 1\n';
const WORKING_PS = 'echo "    1 init"\n';

function world(t, { psScript, withProc }) {
  const root = mkdtempSync(join(tmpdir(), "docs-ps-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ps = join(root, "ps");
  writeFileSync(ps, `#!/bin/sh\n${psScript}`);
  chmodSync(ps, 0o755);
  const procRoot = join(root, "proc");
  if (withProc) {
    mkdirSync(join(procRoot, String(process.pid)), { recursive: true });
    writeFileSync(join(procRoot, String(process.pid), "stat"), `${process.pid} (node) S 1 1 1 0\n`);
  }
  return { findPs: () => ({ path: ps }), procRoot };
}

const psLine = (ports) => docsChecks({ account: "/home/x", env: { PATH: "/usr/bin:/bin" }, exists: () => true, ...ports })[0];

test("a ps that rejects -p and a machine with no process table is a warning that names BusyBox and procps", (t) => {
  const line = psLine(world(t, { psScript: BUSYBOX_PS, withProc: false }));
  assert.equal(line.level, "warn");
  assert.match(line.message, /BusyBox/);
  assert.match(line.message, /procps/);
});

test("a ps that rejects -p is fine when the process table of the kernel can answer", (t) => {
  assert.equal(psLine(world(t, { psScript: BUSYBOX_PS, withProc: true })).level, "ok");
});

test("a ps that answers is fine", (t) => {
  assert.equal(psLine(world(t, { psScript: WORKING_PS, withProc: false })).level, "ok");
});
