import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { localIdentity } from "../../plugins/calmer/skills/calmer/scripts/core/identity.mjs";
import { tmpDir } from "./lib/tmp.mjs";

test("D951: one folder typed in another letter case is one local identity when the filesystem ignores case", (t) => {
  const root = tmpDir(t);
  const folder = join(root, "Work");
  mkdirSync(folder);
  const retyped = join(root, "work");
  if (!existsSync(retyped)) return t.skip("not run: this filesystem keeps letter case");
  assert.deepEqual(localIdentity(retyped), localIdentity(folder));
});
