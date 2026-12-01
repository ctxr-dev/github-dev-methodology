import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { splitComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { createPhysical, nativeRealpath } from "../../plugins/calmer/skills/calmer/scripts/core/authority/resolve-path.mjs";

const physicalOf = (path, physical = createPhysical()) => `/${physical(splitComponents(path)).join("/")}`;

test("an existing prefix is resolved and the rest of a new file is appended", (t) => {
  const root = tmpDir(t);
  writeFiles(root, { "real/a.txt": "x" });
  symlinkSync(join(root, "real"), join(root, "alias"));
  assert.equal(physicalOf(join(root, "alias", "a.txt")), join(root, "real", "a.txt"));
  assert.equal(physicalOf(join(root, "alias", "new", "file.json")), join(root, "real", "new", "file.json"));
});

test("a dot segment is dropped and a double dot after a symlink follows the physical parent", (t) => {
  const root = tmpDir(t);
  mkdirSync(join(root, "a", "b"), { recursive: true });
  mkdirSync(join(root, "elsewhere"));
  symlinkSync(join(root, "a", "b"), join(root, "elsewhere", "link"));
  assert.equal(physicalOf(`${root}/elsewhere/./x`), join(root, "elsewhere", "x"));
  assert.equal(physicalOf(`${root}/elsewhere/link/../x`), join(root, "a", "x"));
  assert.equal(physicalOf(`${root}/elsewhere/nothing/../x`), join(root, "elsewhere", "x"));
});

test("a failing port leaves the path as written and each prefix is asked once", () => {
  const asked = [];
  const physical = createPhysical((path) => {
    asked.push(path);
    throw new Error("no");
  });
  assert.deepEqual(physical(["a", "b"]), ["a", "b"]);
  physical(["a", "b"]);
  assert.deepEqual(asked, ["/a/b", "/a", "/"]);
});

test("the native port canonicalizes an existing path and answers null for a missing one", (t) => {
  const root = tmpDir(t);
  assert.equal(nativeRealpath(root), root);
  assert.equal(nativeRealpath(join(root, "missing")), null);
});
