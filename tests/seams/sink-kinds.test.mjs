import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { SCRIPTS, readSources, scriptFiles } from "../repo-rules/lib/files.mjs";
import { KIND_FORWARDERS, KIND_METHODS, unresolvedKinds } from "../repo-rules/lib/sinks.mjs";
import { seededMasker } from "./lib/masker.mjs";
import { REPO_ROOT, SKILL_DIR } from "./lib/tmp.mjs";

const at = (path) => `${SCRIPTS}/${path}`;
const slice = (entries) => new Map(Object.entries(entries).map(([path, source]) => [at(path), source]));
const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
const check = (entries) => unresolvedKinds(slice(entries), sinks.kinds);
const mystery = (path) => `${at(path)} uses the file kind "mystery", which no sink file maps`;

test("the scan follows exactly the methods that the file seam offers", () => {
  const atomic = createFsAtomic({ sinks, masker: seededMasker(), clock: () => 1 });
  assert.deepEqual([...KIND_METHODS].sort(), Object.keys(atomic).sort());
});

test("a literal kind that no sink file maps is reported for every method of the seam", () => {
  for (const method of KIND_METHODS) assert.deepEqual(check({ "core/x.mjs": `atomic.${method}("mystery", path, value);\n` }), [mystery("core/x.mjs")], method);
  assert.deepEqual(check({ "core/x.mjs": "atomic.removeKind('mystery', path);\n" }), [mystery("core/x.mjs")]);
});

test("a constant of the same file resolves to its kind, exported or not", () => {
  assert.deepEqual(check({ "core/x.mjs": 'const MYSTERY_KIND = "mystery";\nawait atomic.writeKind(MYSTERY_KIND, path, value);\n' }), [mystery("core/x.mjs")]);
  assert.deepEqual(check({ "core/x.mjs": 'export const MYSTERY_KIND = "mystery";\natomic.createExclusive(MYSTERY_KIND, path, bytes);\n' }), [mystery("core/x.mjs")]);
  assert.deepEqual(check({ "core/x.mjs": 'const KNOWN_KIND = "preview";\natomic.removeKind(KNOWN_KIND, path);\natomic.readKind("preview", path);\n' }), []);
});

test("a constant that a file imports resolves in the file that exports it, under its local name", () => {
  const shared = { "core/kinds.mjs": 'export const MYSTERY_KIND = "mystery";\nexport const KNOWN_KIND = "preview";\n' };
  assert.deepEqual(check({ ...shared, "core/use.mjs": 'import { MYSTERY_KIND as WHAT } from "./kinds.mjs";\natomic.copyFileKind(WHAT, from, to);\n' }), [mystery("core/use.mjs")]);
  assert.deepEqual(check({ ...shared, "core/deep/use.mjs": 'import { other, MYSTERY_KIND } from "../kinds.mjs";\natomic.removeEmptyDirKind(MYSTERY_KIND, dir);\n' }), [mystery("core/deep/use.mjs")]);
  assert.deepEqual(check({ ...shared, "core/use.mjs": 'import { KNOWN_KIND } from "./kinds.mjs";\natomic.readKind(KNOWN_KIND, path);\n' }), []);
});

test("a kind that the scan cannot resolve to a name is reported, whatever its spelling", () => {
  const spellings = ["kind", "kinds[0]", "`mystery`", "pick()", "ready ? 'preview' : 'lease'", "IMPORTED_KIND"];
  for (const spelling of spellings) {
    const found = check({ "core/x.mjs": `atomic.readKind(${spelling}, path);\n` });
    assert.equal(found.length, 1, spelling);
    assert.match(found[0], new RegExp(`^${at("core/x.mjs")} passes a file kind that the sink test cannot resolve to a name`), spelling);
  }
  assert.equal(check({ "core/x.mjs": 'import { IMPORTED_KIND } from "./missing.mjs";\natomic.readKind(IMPORTED_KIND, path);\n' }).length, 1);
  assert.equal(check({ "core/x.mjs": 'let LATE_KIND = "preview";\natomic.readKind(LATE_KIND, path);\n' }).length, 1);
});

test("only the pinned helper may pass on a kind that its caller chose", () => {
  const forwarded = "atomic.readKind(kind, path);\nawait atomic.removeKind(kind, path);\n";
  assert.deepEqual(Object.entries(KIND_FORWARDERS), [[at("core/secrets/allow.mjs"), ["kind"]]]);
  assert.deepEqual(check({ "core/secrets/allow.mjs": forwarded }), []);
  assert.equal(check({ "core/secrets/scanrecord.mjs": forwarded }).length, 2);
  assert.equal(check({ "core/secrets/allow.mjs": "atomic.readKind(other, path);\n" }).length, 1);
});

test("the declaration of a seam method is not a call site", () => {
  const declarations = "async function writeKind(kind, path, content) {\n}\nfunction readKind(kind, path) {\n}\nfunction createExclusive (kind, path, bytes) {\n}\n";
  assert.deepEqual(check({ "core/fs-atomic.mjs": declarations }), []);
});

test("the product tree resolves every kind, and the pinned helper still passes a kind on", () => {
  const files = readSources(REPO_ROOT, scriptFiles(REPO_ROOT));
  assert.deepEqual(unresolvedKinds(files, sinks.kinds), []);
  for (const [path, names] of Object.entries(KIND_FORWARDERS)) {
    for (const name of names) assert.match(files.get(path), new RegExp(`Kind\\(${name},`), `${path} no longer forwards ${name}`);
  }
});
