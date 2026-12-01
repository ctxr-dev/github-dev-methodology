import assert from "node:assert/strict";
import { test } from "node:test";
import { FolderError, compileSchema, loadFolder } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

const rows = { type: "array", items: { type: "object", required: ["id"], properties: { id: { type: "string" } } } };

const KEYWORD_CASES = [
  ["type string", { type: "string" }, "x", 3, ["the value must be a string"]],
  ["type integer", { type: "integer" }, 4, 1.5, ["the value must be an integer"]],
  ["type number", { type: "number" }, 1.5, "1", ["the value must be a number"]],
  ["type boolean", { type: "boolean" }, false, 0, ["the value must be a boolean"]],
  ["type object", { type: "object" }, {}, [], ["the value must be an object"]],
  ["type array", { type: "array" }, [], {}, ["the value must be an array"]],
  ["type null", { type: "null" }, null, 0, ["the value must be null"]],
  ["type union", { type: ["integer", "null"] }, null, "x", ["the value must be an integer or null"]],
  ["enum", { enum: ["a", "b"] }, "b", "c", ["the value must be one of a, b"]],
  ["const array", { const: [1, 2] }, [1, 2], [1, 3], ["the value must be [1,2]"]],
  ["const text", { const: "x" }, "x", "y", ['the value must be "x"']],
  ["required", { type: "object", required: ["id", "name"] }, { id: 1, name: 2 }, { id: 1 }, ["name is missing"]],
  ["properties", { type: "object", properties: { a: { type: "string" } } }, { a: "x", b: 1 }, { a: 1 }, ["a must be a string"]],
  ["nested paths", { type: "object", properties: { rows } }, { rows: [{ id: "a" }] }, { rows: [{ id: "a" }, {}, { id: 3 }] }, ["rows[1].id is missing", "rows[2].id must be a string"]],
  ["additionalProperties false", { properties: { a: {} }, additionalProperties: false }, { a: 1 }, { a: 1, b: 2 }, ["b is not allowed"]],
  ["additionalProperties schema", { type: "object", additionalProperties: { type: "integer" } }, { x: 1 }, { x: 1, y: "s" }, ["y must be an integer"]],
  ["items", { type: "array", items: { type: "string" } }, ["a"], ["a", 2], ["[1] must be a string"]],
  ["minItems", { type: "array", minItems: 2 }, [1, 2], [1], ["the value must hold at least 2 items"]],
  ["maxItems", { type: "array", maxItems: 1 }, [1], [1, 2], ["the value must hold at most 1 items"]],
  ["uniqueItems", { type: "array", uniqueItems: true }, [1, 2], [1, 2, 1], ["the value must not repeat an item"]],
  ["minLength", { type: "string", minLength: 2 }, "ab", "a", ["the value must have at least 2 characters"]],
  ["maxLength", { type: "string", maxLength: 2 }, "ab", "abc", ["the value must have at most 2 characters"]],
  ["pattern", { type: "string", pattern: "^[0-9a-f]{4}$" }, "7f3a", "7F3A", ["the value must match ^[0-9a-f]{4}$"]],
  ["minimum", { type: "integer", minimum: 1 }, 1, 0, ["the value must be at least 1"]],
  ["maximum", { type: "integer", maximum: 3 }, 3, 4, ["the value must be at most 3"]],
  ["format date-time", { type: "string", format: "date-time" }, "2026-12-01T09:14:00.000Z", "2026-12-01", ["the value must be a date-time"]],
  ["format date-time with an offset", { format: "date-time" }, "2026-12-01T09:14:00+02:00", "yesterday", ["the value must be a date-time"]],
  ["format date-time with a month that does not exist", { format: "date-time" }, "2026-12-01T09:14:00Z", "2026-13-01T09:14:00Z", ["the value must be a date-time"]],
  ["$ref to $defs", { $defs: { id: { type: "string", minLength: 2 } }, properties: { a: { $ref: "#/$defs/id" }, b: { $ref: "#/$defs/id" } } }, { a: "xx", b: "yy" }, { a: "x", b: "yy" }, ["a must have at least 2 characters"]],
  ["oneOf with no match", { oneOf: [{ type: "string" }, { type: "integer" }] }, 1, true, ["the value must match exactly one of 2 shapes (the value must be a string; the value must be an integer)"]],
  ["oneOf with two matches", { oneOf: [{ type: "integer" }, { minimum: 0 }] }, -1, 5, ["the value matches more than one of 2 shapes"]],
];

for (const [title, schema, good, bad, expected] of KEYWORD_CASES) {
  test(`schema keyword: ${title} passes a good value and names a bad one`, () => {
    const check = compileSchema(schema);
    assert.deepEqual(check(good), []);
    assert.deepEqual(check(bad), expected);
  });
}

test("a keyword that does not apply to the type of the value is ignored", () => {
  const check = compileSchema({ minLength: 5, minimum: 5, minItems: 5, required: ["a"], properties: { a: { type: "string" } } });
  assert.deepEqual([check(true), check(null)], [[], []]);
});

test("annotations are ignored and the empty schema accepts anything", () => {
  const check = compileSchema({ $schema: "https://json-schema.org/draft/2020-12/schema", $id: "x", title: "t", description: "d" });
  assert.deepEqual([check(null), check(1), check({ a: [] })], [[], [], []]);
  assert.deepEqual(compileSchema({})("anything"), []);
});

test("a schema that cannot be read is refused when it is compiled, not when a value is checked", () => {
  assert.throws(() => compileSchema({ requird: ["a"] }), /keyword "requird" is not supported/);
  assert.throws(() => compileSchema({ format: "email" }), /format "email" is not supported/);
  assert.throws(() => compileSchema({ type: "text" }), /type "text" is not supported/);
  assert.throws(() => compileSchema({ properties: { a: { $ref: "#/$defs/none" } } }), /\$ref "#\/\$defs\/none" does not resolve/);
  assert.throws(() => compileSchema({ $ref: "other.json#/x" }), /\$ref "other.json#\/x" does not resolve/);
  assert.throws(() => compileSchema({ properties: { a: { enum: "x" } } }), /enum must be an array/);
});

test("a problem inside a oneOf branch keeps the full path of the value", () => {
  const check = compileSchema({ properties: { row: { oneOf: [{ required: ["pr"], properties: { pr: { type: "integer" } } }, { properties: { pr: { type: "null" } } }] } } });
  assert.deepEqual(check({ row: { pr: 3 } }), []);
  assert.deepEqual(check({ row: { pr: null } }), []);
  assert.deepEqual(check({ row: { pr: "x" } }), ["row must match exactly one of 2 shapes (row.pr must be an integer; row.pr must be null)"]);
});

test("a compiled schema plugs into loadFolder and names the file and the line", (t) => {
  const check = compileSchema({ type: "object", required: ["name"], properties: { name: { type: "string" } } });
  const dir = writeFiles(tmpDir(t), { "a.jsonl": '{"name":"ok"}\n{"id":3}\n', "b.json": '{"name":4}' });
  assert.throws(() => loadFolder(dir, { schema: check }), (error) => {
    assert.ok(error instanceof FolderError);
    assert.deepEqual(error.problems, ["a.jsonl:2: name is missing", "b.json: name must be a string"]);
    return true;
  });
});

test("a compiled schema can be used again and again with the same answers", () => {
  const check = compileSchema({ type: "object", required: ["a"], properties: { a: { type: "integer", minimum: 1 } } });
  assert.deepEqual(check({ a: 0 }), ["a must be at least 1"]);
  assert.deepEqual(check({ a: 0 }), ["a must be at least 1"]);
  assert.deepEqual(check({ a: 1 }), []);
});
