import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { relativeImports } from "./lib/import-graph.mjs";
import { makeTree } from "./lib/omp-tree.mjs";

const filesUnder = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)]));

test("every relative import of every file in the OMP test tree resolves inside the tree", (t) => {
  const { dir } = makeTree(t);
  const missing = filesUnder(dir)
    .filter((file) => /\.(mjs|js)$/.test(file))
    .flatMap((file) => relativeImports(readFileSync(file, "utf8")).map((specifier) => ({ file, target: resolve(dirname(file), specifier) })))
    .filter(({ target }) => !existsSync(target))
    .map(({ file, target }) => `${file.slice(dir.length)} -> ${target.slice(dir.length)}`);
  assert.deepEqual(missing, []);
});

test("relativeImports reads static, re-export and dynamic relative specifiers and ignores bare ones", () => {
  const source = [
    'import { a } from "./a.mjs";',
    'export { b } from "../b.mjs";',
    'const c = () => import("./c.js");',
    'import { d } from "node:path";',
    'import e from "pkg";',
  ].join("\n");
  assert.deepEqual(relativeImports(source), ["./a.mjs", "../b.mjs", "./c.js"]);
});
