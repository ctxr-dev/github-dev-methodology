import assert from "node:assert/strict";
import { existsSync, lstatSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SinkError, createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { tmpDir, writeFiles } from "../../seams/lib/tmp.mjs";

const SINK = { v: 2, slice: "sample", kinds: [{ kind: "note", pattern: "notes/*.md", mode: "document" }] };

test("removeKind removes a file and refuses a symlink, leaving both the link and what it points at", (t) => {
  const root = writeFiles(tmpDir(t), { "sinks/sample.json": JSON.stringify(SINK), "notes/a.md": "removed", "victim.md": "stays" });
  const atomic = createFsAtomic({ sinks: loadSinks(join(root, "sinks")), masker: seededMasker() });
  const file = join(root, "notes", "a.md");
  atomic.removeKind("note", file);
  assert.equal(existsSync(file), false);
  atomic.removeKind("note", file);
  const victim = join(root, "victim.md");
  const link = join(root, "notes", "link.md");
  symlinkSync(victim, link);
  assert.throws(() => atomic.removeKind("note", link), SinkError);
  assert.equal(lstatSync(link).isSymbolicLink(), true);
  assert.equal(readFileSync(victim, "utf8"), "stays");
});
