import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { collect, compare, listGenerators, writeInto } from "../tools/gen/cli.mjs";
import { REPO_ROOT, tmpDir } from "../seams/lib/tmp.mjs";

const generator = (outputs, files) => `export const outputs = ${JSON.stringify(outputs)};\nexport async function generate() {\n  return new Map(${JSON.stringify(files)});\n}\n`;

function genDir(t, sources) {
  const dir = tmpDir(t, "gen-");
  for (const [name, source] of Object.entries(sources)) writeFileSync(join(dir, name), source);
  return dir;
}

test("every generator runs into a temporary folder and matches the committed files", async (t) => {
  const out = tmpDir(t, "gen-out-");
  const { paths, problems } = await writeInto(out);
  assert.deepEqual(problems, []);
  assert.ok(paths.includes("COMPATIBILITY.md"));
  for (const path of paths) assert.equal(readFileSync(join(out, path), "utf8"), readFileSync(join(REPO_ROOT, path), "utf8"), `${path} is stale: run npm run gen`);
  assert.deepEqual(await compare(), { stale: [], problems: [] });
});

test("the runner finds generators by file name and skips itself", async () => {
  const names = await listGenerators();
  assert.ok(names.includes("compat.mjs"));
  assert.ok(!names.includes("cli.mjs"));
});

test("a generator that writes a file not named in its outputs fails and names the file", async (t) => {
  const dir = genDir(t, { "stray.mjs": generator(["A.md"], [["A.md", "a"], ["B.md", "b"]]) });
  const { problems } = await collect({ dir });
  assert.deepEqual(problems, ["stray.mjs wrote B.md, which is not named in its outputs[]"]);
});

test("an output that is promised and not written, and an output claimed twice, both fail", async (t) => {
  const dir = genDir(t, { "a.mjs": generator(["X.md", "Y.md"], [["X.md", "x"]]), "b.mjs": generator(["X.md"], [["X.md", "again"]]) });
  const { problems } = await collect({ dir });
  assert.deepEqual(problems, ["a.mjs names Y.md in outputs[] but did not write it", "X.md is written by both a.mjs and b.mjs"]);
});

test("a stale committed file is reported by path", async (t) => {
  const root = tmpDir(t, "root-");
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs/OUT.md"), "old\n");
  const dir = genDir(t, { "one.mjs": generator(["docs/OUT.md"], [["docs/OUT.md", "new\n"]]) });
  assert.deepEqual(await compare({ root, dir }), { stale: ["docs/OUT.md"], problems: [] });
});

test("a generator that exports no outputs array is refused", async (t) => {
  const dir = genDir(t, { "bad.mjs": "export const nothing = 1;\n" });
  await assert.rejects(() => collect({ dir }), /must export outputs\[\] and generate/);
});
