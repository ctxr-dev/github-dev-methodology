import assert from "node:assert/strict";
import { userInfo } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  accountFolder, calmerHome, defaultHome, homeTree, leaseChainDir, previewFile, readSentinel, repoLayerDir, safeSegment, stateFile,
  switchFile, toolPathsFile, worktreesDir,
} from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

test("the account folder comes from the account database and HOME does not move it", () => {
  const saved = process.env.HOME;
  process.env.HOME = "/tmp/not-the-account";
  try {
    assert.equal(accountFolder(), userInfo().homedir);
  } finally {
    process.env.HOME = saved;
  }
});

test("the sentinel is one plain line: ok, missing, legacy and invalid are told apart", (t) => {
  const account = tmpDir(t);
  assert.equal(readSentinel(account).state, "missing");
  assert.equal(calmerHome(account), null);
  writeFiles(account, { ".calmer.configured": `${join(account, "home")}\n` });
  assert.deepEqual([readSentinel(account).state, calmerHome(account)], ["ok", join(account, "home")]);
  writeFiles(account, { ".calmer.configured": "configured 2\n" });
  assert.deepEqual([readSentinel(account).state, calmerHome(account)], ["legacy", null]);
  writeFiles(account, { ".calmer.configured": "relative/home\n" });
  assert.equal(readSentinel(account).state, "invalid");
  assert.equal(defaultHome(account), join(account, ".calmer"));
});

test("the home tree lists the folders and files of the home", () => {
  const tree = homeTree("/h");
  assert.equal(tree.config, "/h/config.json");
  assert.equal(tree.previews, "/h/previews");
  assert.equal(tree.contrib, "/h/contrib");
  assert.equal(tree.secretsKey, "/h/secrets.key");
  assert.equal(stateFile("/h", "scan", "push"), "/h/state/scan/push");
  assert.equal(switchFile("/h"), "/h/state/switch.json");
  assert.equal(toolPathsFile("/h"), "/h/state/tool-paths");
});

test("repo layers, worktrees and lease chains follow host, owner and repo, and local identities follow the hash", () => {
  const identity = { host: "github.com", owner: "o", repo: "r" };
  assert.equal(repoLayerDir("/h", identity), "/h/repos/github.com/o/r");
  assert.equal(worktreesDir("/h", identity), "/h/worktrees/github.com/o/r");
  assert.equal(leaseChainDir("/h", identity, "ABC-1"), "/h/leases/github.com/o/r/ABC-1");
  assert.equal(repoLayerDir("/h", { host: "local", repo: "0123456789abcdef" }), "/h/repos/local/0123456789abcdef");
});

test("a path segment that could climb or split is refused", () => {
  for (const bad of ["", ".", "..", "a/b", "a\\b", "a\0b"]) assert.throws(() => safeSegment(bad), /not a safe path segment/);
  assert.throws(() => repoLayerDir("/h", { host: "github.com", owner: "..", repo: "r" }), /safe path segment/);
});

test("a preview file name must be a 16-digit hex id", () => {
  assert.equal(previewFile("/h", "0123456789abcdef"), "/h/previews/0123456789abcdef.json");
  for (const bad of ["../x", "0123", "0123456789ABCDEF", "0123456789abcdefg"]) assert.throws(() => previewFile("/h", bad), /not a preview id/);
});
