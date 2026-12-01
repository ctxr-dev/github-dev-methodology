import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { UNKNOWN_CLIENT, createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir, writeTree } from "../helpers.mjs";

const SAFE_PATH = "/usr/bin:/bin";
const PS_TABLE = ['case "$4" in', '100) echo "   50 node";;', '50) echo "   20 -zsh";;', '20) echo "    1 /opt/bin/claude";;', "*) exit 1;;", "esac", ""].join("\n");

function homeWith(t, tools, record = (paths) => paths) {
  const home = tmpDir(t);
  const paths = {};
  for (const [name, script] of Object.entries(tools)) {
    const path = join(home, "bin", name);
    writeTree(home, { [`bin/${name}`]: `#!/bin/sh\n${script}\n` });
    chmodSync(path, 0o755);
    paths[name] = path;
  }
  writeTree(home, { "state/tool-paths": JSON.stringify(record(paths)) });
  return home;
}

const ancestorOf = (home) => createExec({ home, env: { PATH: SAFE_PATH } }).clientAncestor({ start: 100 });

test("a record that lists git and gh and has no ps entry counts as a client above, the safe side", (t) => {
  const home = homeWith(t, { git: "echo git", gh: "echo gh", ps: PS_TABLE }, ({ git, gh }) => ({ git, gh }));
  assert.equal(ancestorOf(home), UNKNOWN_CLIENT);
});

test("the same record with its ps entry walks the ancestors and finds the client", (t) => {
  const home = homeWith(t, { git: "echo git", gh: "echo gh", ps: PS_TABLE });
  assert.equal(ancestorOf(home), "claude");
});

test("a ps entry that is empty, relative or not text counts as a client above", (t) => {
  for (const entry of ["", "ps", "./bin/ps", 5, null, ["/bin/ps"]]) {
    const home = homeWith(t, { ps: PS_TABLE }, () => ({ ps: entry }));
    assert.equal(ancestorOf(home), UNKNOWN_CLIENT, JSON.stringify(entry));
  }
});

test("a ps entry that names a missing file or a file that is not executable counts as a client above", (t) => {
  const missing = homeWith(t, { ps: PS_TABLE }, ({ ps }) => ({ ps: `${ps}-gone` }));
  assert.equal(ancestorOf(missing), UNKNOWN_CLIENT);
  const plain = homeWith(t, { ps: PS_TABLE });
  chmodSync(join(plain, "bin/ps"), 0o644);
  assert.equal(ancestorOf(plain), UNKNOWN_CLIENT);
});
