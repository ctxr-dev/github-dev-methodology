import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { GUARD_DATA_FILES, checkGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";

const guard = loadGuardData(join(SKILL_DIR, "assets/guard"));
const g = (text) => ["git", ...text.split(" ")];

test("the guard data folder loads, every file is listed and the whole check is clean", () => {
  assert.deepEqual(Object.keys(guard).sort(), Object.keys(GUARD_DATA_FILES).sort());
  assert.deepEqual(checkGuardData(guard), []);
  for (const file of Object.values(GUARD_DATA_FILES)) assert.equal(JSON.parse(readFileSync(join(SKILL_DIR, "assets/guard", file), "utf8")).v, 1, file);
});

test("a missing file and a file that is not JSON fail with the file name", async () => {
  const { loadGuardData: load } = await import("../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs");
  assert.throws(() => load("/nowhere"), /remote-refs.json cannot be read/);
  const read = (path) => (path.endsWith("readers.json") ? "{" : readFileSync(path, "utf8"));
  assert.throws(() => load(join(SKILL_DIR, "assets/guard"), read), /readers.json cannot be read/);
});

test("the whole check reports a break in any one file", () => {
  const broken = structuredClone(guard);
  broken.readers.readers.push("a/b");
  broken.remoteRefs.forms[0].nearMisses.push(["git", "update-ref", "refs/remotes/o/x", "HEAD"]);
  const text = checkGuardData(broken).join("\n");
  assert.match(text, /readers.json/);
  assert.match(text, /remote-refs.json/);
});
