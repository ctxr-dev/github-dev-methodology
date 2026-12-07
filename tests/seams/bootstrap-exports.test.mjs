import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS, readSources, scriptFiles } from "../repo-rules/lib/files.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const COMPOSITION_PATHS = [`${SCRIPTS}/bootstrap.mjs`, `${SCRIPTS}/bootstrap/production-ports.mjs`];
const ROOT_PATH = COMPOSITION_PATHS[0];
const EXPORT_DECLARATION = /^export (?:async )?(?:function|const) (\w+)/gm;

const occurrences = (source, name) => (source.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length;

function unusedExports(own, others) {
  const exported = [...own.matchAll(EXPORT_DECLARATION)].map((match) => match[1]);
  return exported.filter((name) => occurrences(own, name) === 1 && !others.some((source) => occurrences(source, name) > 0));
}

test("every export of the composition root and its port factories has a user in another script or inside its own file", () => {
  const sources = readSources(REPO_ROOT, scriptFiles(REPO_ROOT));
  assert.match(sources.get(ROOT_PATH), /^export (?:async )?function productionContext\b/m);
  for (const path of COMPOSITION_PATHS) {
    assert.ok(sources.has(path), `${path} is a script`);
    const others = [...sources].filter(([other]) => other !== path).map(([, source]) => source);
    assert.deepEqual(unusedExports(sources.get(path), others), [], path);
  }
});

test("the export scan names a function that nothing calls and spares a name that another script or the root uses", () => {
  const own = "export function dead() {}\nexport const shared = 1;\nexport async function inside() {}\nawait inside();\n";
  assert.deepEqual(unusedExports(own, ["import { shared } from './root.mjs';"]), ["dead"]);
  assert.deepEqual(unusedExports(own, []), ["dead", "shared"]);
});
