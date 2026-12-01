import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS, readSources, scriptFiles } from "./lib/files.mjs";
import { hasComputedImport, importViolations, specifiersOf, zoneOf } from "./lib/imports.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const at = (path) => `${SCRIPTS}/${path}`;
const files = (entries) => new Map(Object.entries(entries).map(([path, source]) => [at(path), source]));
const existing = (...paths) => Object.fromEntries(paths.map((path) => [path, "export const x = 1;\n"]));

test("no core file imports a provider or a client, and the scripts import no package", () => {
  const sources = readSources(REPO_ROOT, scriptFiles(REPO_ROOT));
  assert.ok(sources.size > 10);
  assert.deepEqual(importViolations(sources), []);
});

test("a core module that imports a provider fails and the file is named", () => {
  const found = importViolations(files({ "core/x.mjs": 'import { q } from "../providers/github/queries.mjs";\n', ...existing("providers/github/queries.mjs") }));
  assert.deepEqual(found, [`${at("core/x.mjs")} (core) imports ../providers/github/queries.mjs (providers)`]);
});

test("core to clients, providers to clients, clients to providers and commands to either all fail", () => {
  const source = (target) => `import { y } from "${target}";\n`;
  const found = importViolations(files({
    "core/a.mjs": source("../clients/claude.mjs"), "providers/github/b.mjs": source("../../clients/claude.mjs"), "clients/c.mjs": source("../providers/github/q.mjs"),
    "commands/d.mjs": source("../providers/github/q.mjs"), "commands/e.mjs": source("../clients/claude.mjs"), ...existing("clients/claude.mjs", "providers/github/q.mjs"),
  }));
  assert.equal(found.length, 5);
});

test("only the composition root and the dispatcher import all three zones", () => {
  const all = 'import { a } from "./core/a.mjs";\nimport { b } from "./providers/github/q.mjs";\nimport { c } from "./clients/claude.mjs";\n';
  assert.deepEqual(importViolations(files({ "bootstrap.mjs": all, "calmer.mjs": all, ...existing("core/a.mjs", "providers/github/q.mjs", "clients/claude.mjs") })), []);
});

test("a package import, a path outside the scripts and a missing file are all reported", () => {
  const found = importViolations(files({ "core/a.mjs": 'import x from "lodash";\nimport y from "../../../../../tests/helpers/z.mjs";\nimport z from "./missing.mjs";\n' }));
  assert.equal(found.length, 3);
  assert.match(found.join("\n"), /the plugin has no dependencies/);
  assert.match(found.join("\n"), /leaves the scripts folder/);
  assert.match(found.join("\n"), /does not exist/);
});

test("import forms are all read: static, re-export, side effect and literal dynamic", () => {
  const source = 'import a from "./a.mjs";\nexport { b } from "./b.mjs";\nimport "./c.mjs";\nconst d = await import("./d.mjs");\nconst e = await import(name);\n';
  assert.deepEqual(specifiersOf(source).sort(), ["./a.mjs", "./b.mjs", "./c.mjs", "./d.mjs"]);
  assert.equal(hasComputedImport(source), true);
  assert.equal(hasComputedImport('await import("./d.mjs");'), false);
  assert.equal(zoneOf(at("core/x.mjs")), "core");
  assert.equal(zoneOf(at("bootstrap.mjs")), "top");
  assert.equal(zoneOf("tests/x.mjs"), null);
});

test("a computed import is found every time it is asked about, not every other time", () => {
  const computed = "const e = await import(name);\n";
  assert.deepEqual([hasComputedImport(computed), hasComputedImport(computed), hasComputedImport(computed)], [true, true, true]);
  assert.deepEqual([hasComputedImport("x"), hasComputedImport(computed), hasComputedImport("await import('./a.mjs');")], [false, true, false]);
});
