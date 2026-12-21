import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { UNKNOWN_CLIENT, createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

const SAFE_PATH = "/usr/bin:/bin";
const BUSYBOX_PS = ['echo "ps: unrecognized option: p" >&2', 'echo "BusyBox v1.38.0 multi-call binary." >&2', "exit 1", ""].join("\n");
const SILENT_PS = "exit 0\n";

function homeWithPs(t, script) {
  const home = tmpDir(t);
  mkdirSync(join(home, "bin"));
  const ps = join(home, "bin/ps");
  writeFileSync(ps, `#!/bin/sh\n${script}`);
  chmodSync(ps, 0o755);
  writeFiles(home, { "state/tool-paths": JSON.stringify({ ps }) });
  return home;
}

function procTable(t, rows) {
  const root = tmpDir(t, "proc-");
  for (const [pid, stat] of Object.entries(rows)) writeFiles(root, { [`${pid}/stat`]: stat });
  return root;
}

const stat = (pid, comm, ppid) => `${pid} (${comm}) S ${ppid} ${pid} ${pid} 0 -1 4194560 100 0 0 0 1 1 0 0 20 0 1 0 5 1000 100 18446744073709551615\n`;
const CHAIN = { 100: stat(100, "node", 50), 50: stat(50, "ash", 20), 20: stat(20, "claude", 1) };
const FLAT = { 100: stat(100, "node", 50), 50: stat(50, "ash", 20), 20: stat(20, "sh", 1) };

const ancestorOf = (home, procRoot) => createExec({ home, procRoot, env: { PATH: SAFE_PATH } }).clientAncestor({ start: 100 });

test("a ps that rejects -p, as BusyBox does, is replaced by the process table of the kernel and finds the client", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorOf(home, procTable(t, CHAIN)), "claude");
});

test("a ps that rejects -p and a process table with no client above gives no client, so init can run", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorOf(home, procTable(t, FLAT)), null);
});

test("a ps that prints nothing falls back to the process table in the same way", (t) => {
  const home = homeWithPs(t, SILENT_PS);
  assert.equal(ancestorOf(home, procTable(t, CHAIN)), "claude");
});

test("a ps that cannot answer and no readable process table count as a client above, the safe side", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorOf(home, join(tmpDir(t), "no-proc")), UNKNOWN_CLIENT);
});

test("a process table that lacks one ancestor counts as a client above", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  const { 50: _gone, ...broken } = CHAIN;
  assert.equal(ancestorOf(home, procTable(t, broken)), UNKNOWN_CLIENT);
});

test("a process name with spaces and brackets is read up to the last bracket", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  const rows = { ...CHAIN, 50: stat(50, "a (b) c", 20) };
  assert.equal(ancestorOf(home, procTable(t, rows)), "claude");
});

test("a process table row that is not a line of the stat file counts as a client above", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorOf(home, procTable(t, { ...CHAIN, 50: "garbage\n" })), UNKNOWN_CLIENT);
});

test("a record with no ps entry refuses even when a process table could answer", (t) => {
  const home = tmpDir(t);
  writeFiles(home, { "state/tool-paths": JSON.stringify({}) });
  assert.equal(ancestorOf(home, procTable(t, CHAIN)), UNKNOWN_CLIENT);
});

test("a ps that answers is believed, and the process table is not asked", (t) => {
  const home = homeWithPs(t, ['case "$4" in', '100) echo "   20 node";;', '20) echo "    1 sh";;', "esac", ""].join("\n"));
  assert.equal(ancestorOf(home, procTable(t, CHAIN)), null);
});

const unbrokenChain = (length) => Object.fromEntries(Array.from({ length }, (_, i) => [i + 2, stat(i + 2, "sh", i + 1)]));
const ancestorFrom = (home, procRoot, start) => createExec({ home, procRoot, env: { PATH: SAFE_PATH } }).clientAncestor({ start });

test("a chain of 64 processes that reaches the first process with no client gives no client", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorFrom(home, procTable(t, unbrokenChain(64)), 65), null);
});

test("a chain of more than 64 processes is not walked to its end, so it counts as a client above", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  assert.equal(ancestorFrom(home, procTable(t, unbrokenChain(65)), 66), UNKNOWN_CLIENT);
});

test("a client that sits beyond the depth cap is never met, and the chain counts as a client above", (t) => {
  const home = homeWithPs(t, BUSYBOX_PS);
  const rows = { ...unbrokenChain(70), 2: stat(2, "claude", 1) };
  assert.equal(ancestorFrom(home, procTable(t, rows), 71), UNKNOWN_CLIENT);
});
