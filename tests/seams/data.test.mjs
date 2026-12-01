import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { test } from "node:test";
import { FolderError, loadFolder } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { specifiersOf } from "../repo-rules/lib/imports.mjs";
import { REPO_ROOT, tmpDir, writeFiles } from "./lib/tmp.mjs";

const GATE_OWNERSHIP = "openspec/ownership/process-tooling.json";
const GATE_LOADER = "tests/tools/openspec/lib/ownership.mjs";
const covers = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);

function mjsFilesUnder(path) {
  const full = join(REPO_ROOT, path);
  if (!existsSync(full)) return [];
  if (statSync(full).isFile()) return path.endsWith(".mjs") ? [path] : [];
  return readdirSync(full).flatMap((name) => mjsFilesUnder(`${path}/${name}`));
}

function leavingImports(sources, prefixes) {
  return [...sources].flatMap(([path, source]) => specifiersOf(source)
    .filter((specifier) => specifier.startsWith("."))
    .filter((specifier) => !prefixes.some((prefix) => covers(prefix, posix.join(posix.dirname(path), specifier))))
    .map((specifier) => `${path} imports ${specifier}, which leaves the gate tooling`));
}

const needsName = (value) => (typeof value?.name === "string" ? [] : ["name must be a string"]);

test("loadFolder reads json and jsonl files in path order", (t) => {
  const dir = writeFiles(tmpDir(t), {
    "b/two.json": '{"name":"two"}',
    "a.jsonl": '{"name":"a1"}\n\n{"name":"a2"}\n',
    "a/one.json": '{"name":"one"}',
    "notes.txt": "ignored",
  });
  const { entries, digest } = loadFolder(dir, { schema: needsName });
  assert.deepEqual(entries.map((entry) => [entry.file, entry.line ?? null, entry.value.name]), [
    ["a.jsonl", 1, "a1"], ["a.jsonl", 3, "a2"], ["a/one.json", null, "one"], ["b/two.json", null, "two"],
  ]);
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test("the digest follows the bytes that the reader returns and not the bytes on disk", (t) => {
  const dir = writeFiles(tmpDir(t), { "x.json": '{"name":"disk"}' });
  const honest = loadFolder(dir, { schema: needsName }).digest;
  const swapped = Buffer.from('{"name":"other"}');
  const lying = loadFolder(dir, { schema: needsName, read: () => swapped });
  assert.equal(lying.entries[0].value.name, "other");
  assert.notEqual(lying.digest, honest);
  const expected = createHash("sha256").update(`x.json\n${swapped.length}\n`).update(swapped).digest("hex");
  assert.equal(lying.digest, expected);
  assert.equal(loadFolder(dir, { schema: needsName, read: readFileSync }).digest, honest);
});

test("a bad line is named with its file and line", (t) => {
  const dir = writeFiles(tmpDir(t), { "rules.jsonl": '{"name":"ok"}\n{"name":"ok2"}\n{"id":3}\n' });
  assert.throws(() => loadFolder(dir, { schema: needsName }), (error) => {
    assert.ok(error instanceof FolderError);
    assert.deepEqual(error.problems, ["rules.jsonl:3: name must be a string"]);
    return true;
  });
});

test("a whole json file is checked as a whole and a broken file is named", (t) => {
  const dir = writeFiles(tmpDir(t), { "good.json": '{"name":"g"}', "bad.json": "{ nope", "wrong.json": "[]", "lines.jsonl": '{"name":"a"}\nnot json\n' });
  assert.throws(() => loadFolder(dir, { schema: needsName }), (error) => {
    assert.deepEqual(error.problems, ["bad.json: not valid JSON", "lines.jsonl:2: not valid JSON", "wrong.json: name must be a string"]);
    return true;
  });
});

test("a label prefixes the reported names and a missing folder is a FolderError", (t) => {
  const dir = writeFiles(tmpDir(t), { "bad.json": "{" });
  assert.throws(() => loadFolder(dir, { label: "openspec/ownership" }), /openspec\/ownership\/bad\.json: not valid JSON/);
  assert.throws(() => loadFolder(`${dir}/missing`), FolderError);
});

test("no gate tool file imports a file outside the tests/tools prefixes of process-tooling", () => {
  const prefixes = JSON.parse(readFileSync(join(REPO_ROOT, GATE_OWNERSHIP), "utf8")).prefixes.filter((prefix) => prefix.startsWith("tests/tools/"));
  const sources = new Map(prefixes.flatMap(mjsFilesUnder).map((path) => [path, readFileSync(join(REPO_ROOT, path), "utf8")]));
  assert.ok(sources.size > 20);
  assert.deepEqual(leavingImports(sources, prefixes), []);
});

test("a planted import of product code or of a sibling tool folder is named", () => {
  const sources = new Map([
    ["tests/tools/openspec/lib/x.mjs", 'import { loadFolder } from "../../../../plugins/calmer/skills/calmer/scripts/core/data.mjs";\nimport { y } from "./y.mjs";\n'],
    ["tests/tools/gate/z.mjs", 'const loaded = await import("../release/integrity.mjs");\n'],
  ]);
  assert.deepEqual(leavingImports(sources, ["tests/tools/openspec", "tests/tools/gate"]), [
    "tests/tools/openspec/lib/x.mjs imports ../../../../plugins/calmer/skills/calmer/scripts/core/data.mjs, which leaves the gate tooling",
    "tests/tools/gate/z.mjs imports ../release/integrity.mjs, which leaves the gate tooling",
  ]);
});

test("the gate ownership loader is a parser of its own and does not import data.mjs", () => {
  const importsData = (source) => specifiersOf(source).filter((specifier) => posix.basename(specifier) === "data.mjs");
  const specifiers = specifiersOf(readFileSync(join(REPO_ROOT, GATE_LOADER), "utf8"));
  assert.ok(specifiers.includes("./path-prefix.mjs"));
  assert.deepEqual(importsData(readFileSync(join(REPO_ROOT, GATE_LOADER), "utf8")), []);
  assert.equal(importsData('import { loadFolder } from "../../../../plugins/calmer/skills/calmer/scripts/core/data.mjs";').length, 1);
});
