import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CLIENT_NAMES, PS_CANDIDATES, UNKNOWN_CLIENT, clientAncestor, findOnPath, firstRecordPs } from "../tools/gate/client-ancestor.mjs";
import { fakeBin, put, tempDir } from "../gate/helpers.mjs";

const chain = (rows) => (ps, pid) => (rows[pid] === undefined ? { status: 1, stdout: "" } : { status: 0, stdout: rows[pid] });

test("a client above npm and a shell is found, whatever its path", () => {
  const run = chain({ 100: "   90 node\n", 90: "   80 npm\n", 80: "   70 -zsh\n", 70: "    1 /Applications/Claude Code/claude\n" });
  assert.equal(clientAncestor({ ps: "/bin/ps", from: 100, run }), "claude");
});

test("every client name is recognised and an unrelated name is not", () => {
  assert.deepEqual(CLIENT_NAMES, ["claude", "codex", "omp"]);
  for (const name of CLIENT_NAMES) assert.equal(clientAncestor({ ps: "ps", from: 5, run: chain({ 5: `  1 ${name}\n` }) }), name);
  assert.equal(clientAncestor({ ps: "ps", from: 5, run: chain({ 5: "  1 claude-helper\n" }) }), null);
});

test("a terminal chain that ends at init has no client", () => {
  const run = chain({ 100: " 90 node\n", 90: " 80 npm\n", 80: " 1 Terminal\n" });
  assert.equal(clientAncestor({ ps: "/bin/ps", from: 100, run }), null);
});

test("a ps that fails or prints nothing makes the ancestry unknown, never clean", () => {
  assert.equal(clientAncestor({ ps: "/bin/ps", from: 100, run: chain({}) }), UNKNOWN_CLIENT);
  assert.equal(clientAncestor({ ps: "/bin/ps", from: 100, run: chain({ 100: "garbage\n" }) }), UNKNOWN_CLIENT);
});

test("a loop in the parent chain ends instead of hanging", () => {
  const run = chain({ 100: " 90 node\n", 90: " 100 npm\n" });
  assert.equal(clientAncestor({ ps: "/bin/ps", from: 100, run }), null);
});

test("the real ancestry of this test process reads without error", () => {
  const ps = firstRecordPs();
  assert.ok(ps !== null);
  assert.notEqual(clientAncestor({ ps }), UNKNOWN_CLIENT);
});

test("ps is the first of /bin/ps and /usr/bin/ps that is executable", () => {
  assert.deepEqual(PS_CANDIDATES, ["/bin/ps", "/usr/bin/ps"]);
  const dir = tempDir("ps-candidates-");
  fakeBin(dir, "first");
  fakeBin(dir, "second");
  put(dir, "plain", "not executable\n", 0o644);
  const picked = (list) => {
    try {
      return firstRecordPs(list);
    } catch (error) {
      return `threw: ${error.code ?? error.message}`;
    }
  };
  assert.equal(picked([join(dir, "missing"), join(dir, "plain"), join(dir, "second"), join(dir, "first")]), join(dir, "second"));
  assert.equal(picked([join(dir, "missing"), join(dir, "plain")]), null);
  chmodSync(join(dir, "first"), 0o644);
  assert.equal(picked([join(dir, "first")]), null);
});

test("findOnPath returns the real path of the first executable and skips empty entries", () => {
  const first = fakeBin(tempDir("path-a-"), "tool");
  const second = fakeBin(tempDir("path-b-"), "tool");
  assert.equal(findOnPath("tool", `::${first}:${second}`), join(first, "tool"));
  assert.equal(findOnPath("absent", `${first}:${second}`), null);
  assert.equal(findOnPath("tool", ""), null);
});
