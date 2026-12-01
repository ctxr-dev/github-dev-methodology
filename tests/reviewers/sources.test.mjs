import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPTS = fileURLToPath(new URL("../../plugins/calmer/skills/calmer/scripts/", import.meta.url));
const sourcesOf = (folder) => readdirSync(join(SCRIPTS, folder)).filter((name) => name.endsWith(".mjs")).map((name) => ({ name: `${folder}/${name}`, text: readFileSync(join(SCRIPTS, folder, name), "utf8") }));
const CORE = [...sourcesOf("core/watch"), ...sourcesOf("core/reviewers")];

test("the core folders of this change import no GitHub module and no provider", () => {
  assert.ok(CORE.length >= 8);
  for (const { name, text } of CORE) {
    for (const [, target] of text.matchAll(/from\s+"([^"]+)"/g)) assert.ok(!/providers|github/i.test(target), `${name} imports ${target}`);
  }
});

test("the sources of core/watch compute neither event nor needs_you", () => {
  const watch = sourcesOf("core/watch");
  assert.ok(watch.length >= 3);
  for (const { name, text } of watch) assert.doesNotMatch(text, /\b(?:event|needs_you)\s*[:=](?!=)/, name);
});
