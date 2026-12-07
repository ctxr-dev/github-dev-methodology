import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { SCRIPTS_DIR, tmpDir } from "./lib/tmp.mjs";

const RULES = Object.freeze([
  { name: "the stored kind of a contribution send", pattern: /["'`]contribute-send/, declaredIn: ["core/contribute/record.mjs"] },
  { name: "the stored kind of the change-host fingerprint", pattern: /["'`]change-host-fingerprint["'`]/, declaredIn: ["core/merge/governance-record.mjs"] },
  { name: "the path of the tool-paths record", pattern: /["'`]state["'`]\s*,\s*["'`]tool-paths["'`]/, declaredIn: [] },
]);

const sourcesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourcesUnder(path);
  return entry.name.endsWith(".mjs") ? [path] : [];
});

function strays(root, rules) {
  return rules.flatMap((rule) => sourcesUnder(root)
    .map((path) => relative(root, path))
    .filter((file) => !rule.declaredIn.includes(file))
    .filter((file) => rule.pattern.test(readFileSync(join(root, file), "utf8")))
    .map((file) => `${rule.name} is spelled again in ${file}`));
}

test("every literal that one module declares appears in no other script of the skill", () => {
  assert.deepEqual(strays(SCRIPTS_DIR, RULES), []);
});

test("a spelling outside the declaring module is reported and the declaring module is not", (t) => {
  const root = tmpDir(t, "duplicate-literals-");
  mkdirSync(join(root, "core", "contribute"), { recursive: true });
  writeFileSync(join(root, "core", "contribute", "record.mjs"), 'export const SEND_KIND = "contribute-send";\n');
  writeFileSync(join(root, "core", "preview.mjs"), 'const KINDS = { "contribute-send": 1 };\n');
  writeFileSync(join(root, "core", "ports.mjs"), 'join(home, "state", "tool-paths");\n');
  writeFileSync(join(root, "core", "clean.mjs"), 'import { SEND_KIND } from "./contribute/record.mjs";\n');
  assert.deepEqual(strays(root, RULES), [
    "the stored kind of a contribution send is spelled again in core/preview.mjs",
    "the path of the tool-paths record is spelled again in core/ports.mjs",
  ]);
});
