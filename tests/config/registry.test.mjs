import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { RegistryError, loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { ROW_FIELDS, checkRow } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { SKILL_DIR, tmpDir } from "./lib/world.mjs";

const base = { id: "a.b", type: "boolean", layers: ["global"], default: false, requires: [], since: 1, category: "x", profile_derived: false, per_reviewer: false, yield: null, copy: null };

function folder(t, files) {
  const dir = tmpDir(t, "reg-");
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

test("a valid row passes and the row has exactly the fixed fields", () => {
  assert.deepEqual(checkRow(base, "row"), []);
  assert.deepEqual(Object.keys(base).sort(), [...ROW_FIELDS].sort());
});

test("a row with a retired field is refused and the field is named", (t) => {
  for (const field of ["aliases", "deprecated", "keys_version"]) {
    assert.match(checkRow({ ...base, [field]: 1 }, "row").join("\n"), new RegExp(field));
    const dir = folder(t, { "a.json": [{ ...base, [field]: 1 }] });
    assert.throws(() => loadRegistry(dir), (error) => error instanceof RegistryError && error.message.includes(field));
  }
});

test("a missing field, an unknown field and a malformed field are each named", () => {
  const { since, ...without } = base;
  assert.match(checkRow(without, "row").join("\n"), /since/);
  assert.match(checkRow({ ...base, extra: 1 }, "row").join("\n"), /extra/);
  assert.match(checkRow({ ...base, since: "1" }, "row").join("\n"), /since/);
  assert.match(checkRow({ ...base, since: 0 }, "row").join("\n"), /since/);
  assert.match(checkRow({ ...base, default: "yes" }, "row").join("\n"), /default/);
  assert.match(checkRow({ ...base, layers: [] }, "row").join("\n"), /layers/);
  assert.match(checkRow({ ...base, layers: ["repo", "repo"] }, "row").join("\n"), /layers/);
  assert.match(checkRow({ ...base, layers: ["team"] }, "row").join("\n"), /layers/);
  assert.match(checkRow({ ...base, id: "Bad Id" }, "row").join("\n"), /id/);
  assert.match(checkRow({ ...base, requires: "change-host" }, "row").join("\n"), /requires/);
  assert.match(checkRow({ ...base, yield: "x" }, "row").join("\n"), /yield/);
  assert.match(checkRow({ ...base, copy: "" }, "row").join("\n"), /copy/);
  assert.match(checkRow({ ...base, sessionContext: "yes" }, "row").join("\n"), /sessionContext/);
});

test("since is the plain stamp 1 in v2.0.0 and no other number is accepted", () => {
  assert.deepEqual(checkRow({ ...base, since: 1 }, "row"), []);
  assert.match(checkRow({ ...base, since: 2 }, "row").join("\n"), /since/);
});

test("a duplicate id fails and names both files", (t) => {
  const dir = folder(t, { "one.json": [base], "two.json": [{ ...base, type: "string", default: "x" }] });
  assert.throws(() => loadRegistry(dir), (error) => error instanceof RegistryError && error.message.includes("one.json") && error.message.includes("two.json") && error.message.includes("a.b"));
  const same = folder(t, { "one.json": [base, base] });
  assert.throws(() => loadRegistry(same), /a\.b/);
});

test("a metrics key is refused", (t) => {
  assert.match(checkRow({ ...base, id: "metrics.enabled" }, "row").join("\n"), /metrics/);
  assert.throws(() => loadRegistry(folder(t, { "m.json": [{ ...base, id: "metrics.enabled" }] })), /metrics/);
});

test("the registry loads through one folder read and keeps copy files apart from key rows", (t) => {
  const dir = folder(t, { "a.json": [base], "copy/group.json": { "a.b": "the question" } });
  const registry = loadRegistry(dir);
  assert.deepEqual([...registry.rows.keys()], ["a.b"]);
  assert.equal(registry.files.get("a.b"), "a.json");
  assert.match(registry.digest, /^[0-9a-f]{64}$/);
});

test("a registry file that is not an array of rows is refused", (t) => {
  assert.throws(() => loadRegistry(folder(t, { "a.json": base })), /array/);
  assert.throws(() => loadRegistry(folder(t, { "a.json": "{not json" })), /JSON/);
});

test("the shipped registry holds the structural keys with their fixed defaults", () => {
  const { rows } = loadRegistry(join(SKILL_DIR, "assets/registry"));
  assert.equal(rows.get("profile").default, "branches-only");
  assert.equal(rows.get("tracker.kind").default, "none");
  assert.deepEqual(rows.get("provider.github.hosts").default, ["github.com"]);
  assert.deepEqual(rows.get("active").layers, ["repo"]);
  assert.equal(rows.get("active").default, false);
  assert.equal(rows.get("tracker.hint").sessionContext, true);
  assert.ok([...rows.keys()].every((id) => !id.startsWith("metrics.")));
  assert.ok([...rows.values()].every((row) => row.since === 1 && !("aliases" in row) && !("deprecated" in row)));
});

test("every shipped registry file is a topic file of an owner and holds key rows only", () => {
  const dir = join(SKILL_DIR, "assets/registry");
  for (const name of readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".json"))) {
    const rows = JSON.parse(readFileSync(join(dir, name.name), "utf8"));
    assert.ok(Array.isArray(rows) && rows.every((row) => typeof row.id === "string"), name.name);
  }
});
