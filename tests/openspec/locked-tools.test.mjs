import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { LockedToolError, lockedBinary } from "../tools/openspec/lib/locked-tools.mjs";
import { git, makeRepo, makeTree } from "./tree-fixtures.mjs";

const ORIGIN = "https://github.com/acme/widgets.git";

function installTool(stateDir, tool, mode = 0o755) {
  const bin = join(stateDir, "tools", tool, "node_modules", ".bin", tool);
  mkdirSync(dirname(bin), { recursive: true });
  writeFileSync(bin, "#!/bin/sh\necho 1.0.0\n");
  chmodSync(bin, mode);
  return bin;
}

function repoWithOrigin(t) {
  const root = makeRepo(t, { "README.md": "x\n" });
  git(root, "config", "remote.origin.url", ORIGIN);
  return root;
}

const stateOf = (account) => join(account, ".calmer", "repos", "github.com", "acme", "widgets");

test("the binary is the locked copy in the state folder of the repository", (t) => {
  const root = repoWithOrigin(t);
  const account = makeTree(t);
  const bin = installTool(stateOf(account), "openspec");
  assert.equal(lockedBinary(root, "openspec", { GATE_ACCOUNT_HOME: account }), bin);
});

test("each tool has its own folder", (t) => {
  const root = repoWithOrigin(t);
  const account = makeTree(t);
  installTool(stateOf(account), "openspec");
  const skills = installTool(stateOf(account), "skills");
  assert.equal(lockedBinary(root, "skills", { GATE_ACCOUNT_HOME: account }), skills);
});

test("a state folder given in GATE_STATE_DIR is used in a tree that has no git", (t) => {
  const state = makeTree(t);
  const bin = installTool(state, "openspec");
  assert.equal(lockedBinary(makeTree(t), "openspec", { GATE_STATE_DIR: state }), bin);
});

test("a missing copy fails with a plain message that names npm run dev:bootstrap and the path", (t) => {
  const root = repoWithOrigin(t);
  const account = makeTree(t);
  const expected = join(stateOf(account), "tools", "openspec", "node_modules", ".bin", "openspec");
  assert.throws(
    () => lockedBinary(root, "openspec", { GATE_ACCOUNT_HOME: account }),
    (error) => error instanceof LockedToolError && error.message.includes(expected) && error.message.includes("npm run dev:bootstrap"),
  );
});

test("a copy that PATH finds does not count", (t) => {
  const root = repoWithOrigin(t);
  const account = makeTree(t);
  const onPath = makeTree(t);
  writeFileSync(join(onPath, "openspec"), "#!/bin/sh\necho 1.14.1\n", { mode: 0o755 });
  assert.throws(
    () => lockedBinary(root, "openspec", { GATE_ACCOUNT_HOME: account, PATH: onPath }),
    LockedToolError,
  );
});

test("a file that is not executable is not a binary", (t) => {
  const state = makeTree(t);
  installTool(state, "openspec", 0o644);
  assert.throws(() => lockedBinary(makeTree(t), "openspec", { GATE_STATE_DIR: state }), LockedToolError);
});

test("a tree with no origin and no GATE_STATE_DIR says that the state folder cannot be found", (t) => {
  assert.throws(
    () => lockedBinary(makeTree(t), "openspec", { GATE_ACCOUNT_HOME: makeTree(t) }),
    (error) => error instanceof LockedToolError && /state folder/.test(error.message) && /GATE_STATE_DIR/.test(error.message),
  );
});

test("a relative GATE_STATE_DIR is refused", (t) => {
  assert.throws(
    () => lockedBinary(makeTree(t), "openspec", { GATE_STATE_DIR: "state" }),
    (error) => error instanceof LockedToolError && /absolute/.test(error.message),
  );
});
