import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { test } from "node:test";
import { hasComputedImport, specifiersOf } from "../repo-rules/lib/imports.mjs";
import { REPO_ROOT } from "./lib/world.mjs";

const CORE = "plugins/calmer/skills/calmer/scripts/core";
const FOLDER_LOADERS = [`${CORE}/fs-atomic.mjs`, `${CORE}/registry/load.mjs`, `${CORE}/posted-text.mjs`, `${CORE}/secrets/rules-core.mjs`];
const NO_HAND_READS = [`${CORE}/posted-text.mjs`, `${CORE}/outcomes/reply.mjs`];
const FILE_SYSTEM = new Set(["fs", "node:fs", "fs/promises", "node:fs/promises"]);
const LOADER_IMPORT = /\bimport\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
const LOADER_CALL = /(?<![\w.])loadFolder\s*\(/;

const importsLoadFolder = (source) => [...source.matchAll(LOADER_IMPORT)].some(([, names, from]) => posix.basename(from) === "data.mjs" && names.split(",").some((name) => name.trim() === "loadFolder"));

function loaderProblems(path, source) {
  const problems = [];
  if (!importsLoadFolder(source)) problems.push(`${path} does not import loadFolder from data.mjs`);
  if (!LOADER_CALL.test(source)) problems.push(`${path} never calls loadFolder`);
  return problems;
}

function handReadProblems(path, source) {
  const problems = specifiersOf(source).filter((specifier) => FILE_SYSTEM.has(specifier)).map((specifier) => `${path} imports ${specifier}, so it reads a file by hand`);
  if (hasComputedImport(source)) problems.push(`${path} imports a module by a computed name`);
  return problems;
}

const sourceOf = (path) => readFileSync(join(REPO_ROOT, path), "utf8");

test("the sinks, registry, posted-text and secrets-dataset loaders each read their folder through loadFolder", () => {
  assert.deepEqual(FOLDER_LOADERS.flatMap((path) => loaderProblems(path, sourceOf(path))), []);
});

test("the posted text module and the reply composer read no file by hand", () => {
  assert.deepEqual(NO_HAND_READS.flatMap((path) => handReadProblems(path, sourceOf(path))), []);
});

test("a loader that parses its folder by hand, or imports loadFolder and never calls it, is named", () => {
  const byHand = 'import { readFileSync } from "node:fs";\nexport const load = () => JSON.parse(readFileSync(FILE, "utf8"));\n';
  assert.deepEqual(loaderProblems("a.mjs", byHand), ["a.mjs does not import loadFolder from data.mjs", "a.mjs never calls loadFolder"]);
  assert.deepEqual(loaderProblems("b.mjs", 'import { loadFolder } from "./data.mjs";\nexport const load = () => 1;\n'), ["b.mjs never calls loadFolder"]);
  assert.deepEqual(loaderProblems("c.mjs", 'import { loadFolder } from "./data-old.mjs";\nexport const load = () => loadFolder(dir);\n'), ["c.mjs does not import loadFolder from data.mjs"]);
  assert.deepEqual(loaderProblems("d.mjs", 'import { compileSchema } from "./data.mjs";\nexport const load = () => loadFolder(dir);\n'), ["d.mjs does not import loadFolder from data.mjs"]);
});

test("a loader that imports loadFolder in a long import clause and calls it passes", () => {
  const source = 'import {\n  FolderError,\n  loadFolder,\n} from "../data.mjs";\nexport const load = (dir) => loadFolder(dir, { schema });\n';
  assert.deepEqual(loaderProblems("e.mjs", source), []);
});

test("a file that imports a file system module in any spelling, or by a computed name, is named", () => {
  for (const source of ['import { readFileSync } from "node:fs";', 'import fs from "fs";', 'const fs = await import("node:fs/promises");', 'import { readFile } from "fs/promises";']) {
    assert.equal(handReadProblems("f.mjs", `${source}\n`).length, 1, source);
  }
  assert.deepEqual(handReadProblems("g.mjs", "const loaded = await import(name);\n"), ["g.mjs imports a module by a computed name"]);
  assert.deepEqual(handReadProblems("h.mjs", 'import { join } from "node:path";\nimport { loadFolder } from "./data.mjs";\n'), []);
});
