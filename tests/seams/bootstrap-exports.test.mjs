import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS, readSources, scriptFiles } from "../repo-rules/lib/files.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const ROOT_PATH = `${SCRIPTS}/bootstrap.mjs`;
const EXPORT_DECLARATION = /^export (?:async )?(?:function|const) (\w+)/gm;

const occurrences = (source, name) => (source.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length;

function unusedExports(own, others) {
  const exported = [...own.matchAll(EXPORT_DECLARATION)].map((match) => match[1]);
  return exported.filter((name) => occurrences(own, name) === 1 && !others.some((source) => occurrences(source, name) > 0));
}

test("every export of the composition root has a user in another script or inside the root", () => {
  const sources = readSources(REPO_ROOT, scriptFiles(REPO_ROOT));
  const others = [...sources].filter(([path]) => path !== ROOT_PATH).map(([, source]) => source);
  assert.match(sources.get(ROOT_PATH), /^export (?:async )?function productionContext\b/m);
  assert.deepEqual(unusedExports(sources.get(ROOT_PATH), others), []);
});

test("the export scan names a function that nothing calls and spares a name that another script or the root uses", () => {
  const own = "export function dead() {}\nexport const shared = 1;\nexport async function inside() {}\nawait inside();\n";
  assert.deepEqual(unusedExports(own, ["import { shared } from './root.mjs';"]), ["dead"]);
  assert.deepEqual(unusedExports(own, []), ["dead", "shared"]);
});
