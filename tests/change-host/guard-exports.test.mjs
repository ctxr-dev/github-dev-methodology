import assert from "node:assert/strict";
import { test } from "node:test";
import * as guard from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { readSources, scriptFiles } from "../repo-rules/lib/files.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const GUARD_IMPORT = /import\s*\{([^}]*)\}\s*from\s*"[^"]*guard\/index\.mjs"/g;

const namesIn = (list) => list.split(",").map((entry) => entry.trim().split(/\s+as\s+/)[0]).filter((name) => name !== "");

function importedNames(sources) {
  const names = new Set();
  for (const source of sources.values()) for (const match of source.matchAll(GUARD_IMPORT)) for (const name of namesIn(match[1])) names.add(name);
  return names;
}

test("CHA-10: every export of the guard table module is imported by a script", () => {
  const used = importedNames(readSources(REPO_ROOT, scriptFiles(REPO_ROOT)));
  assert.deepEqual(Object.keys(guard).filter((name) => !used.has(name)), []);
  assert.ok(used.has("guardPatterns"));
});

test("the import scan reads plain, aliased and multi-line import lists", () => {
  const sources = new Map([
    ["a.mjs", 'import { guardPatterns } from "./guard/index.mjs";'],
    ["b.mjs", 'import {\n  one as first,\n  two,\n} from "../guard/index.mjs";'],
    ["c.mjs", 'import { three } from "./guard/other.mjs";'],
  ]);
  assert.deepEqual([...importedNames(sources)].sort(), ["guardPatterns", "one", "two"]);
});
