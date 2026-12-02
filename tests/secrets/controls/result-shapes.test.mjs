import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { maskToolResult } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { DATA_DIR } from "./helpers.mjs";

const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const mask = (tool, response, extra = {}) => maskToolResult({ tool, response, masker, ...extra });
const shapeOf = (value) => (Array.isArray(value) ? value.map(shapeOf) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shapeOf(item)])) : typeof value);

const SHAPES = [
  ["Bash", { stdout: `out ${SEED}`, stderr: "", interrupted: false }],
  ["Read", { type: "text", file: { filePath: "/r/a.txt", content: `line\n${SEED}\n`, numLines: 2 } }],
  ["Grep", [{ path: "a.txt", line: 3, text: `x ${SEED}` }, { path: "b.txt", line: 9, text: "clean" }]],
  ["Glob", { filenames: ["a.txt", `${SEED}.txt`], numFiles: 2 }],
  ["WebFetch", { result: `page ${SEED}`, code: 200, bytes: 12 }],
  ["mcp__srv__tool", { content: [{ type: "text", text: `a ${SEED}` }, { type: "text", text: "b" }] }, "an MCP content array"],
  ["mcp__srv__tool", { rows: [{ cells: [["x", SEED]] }] }, "an MCP nested array in an object"],
];

for (const [tool, response, label = `${tool} result`] of SHAPES) {
  test(`C104: a seeded token in a ${label} is masked, and the keys and the array lengths stay`, async () => {
    const { value } = await mask(tool, response);
    assert.ok(!JSON.stringify(value).includes(SEED));
    assert.deepEqual(shapeOf(value), shapeOf(response));
  });
}

test("C104: a key that is the token is masked and the other keys and the lengths stay", async () => {
  const response = { [SEED]: "v", other: ["a", "b"] };
  const { value } = await mask("mcp__srv__tool", response);
  assert.ok(!JSON.stringify(value).includes(SEED));
  assert.equal(Object.keys(value).length, 2);
  assert.equal(value.other.length, 2);
});

test("C104: a shape that the walker does not know is masked in every string and recorded by tool and key names only", async () => {
  const records = [];
  const response = { surprise: { deeper: [SEED], more: { leaf: `x ${SEED}` } } };
  const { value, unknownShape } = await mask("mcp__srv__tool", response, { onUnknown: async (record) => records.push(record) });
  assert.equal(unknownShape, true);
  assert.ok(!JSON.stringify(value).includes(SEED));
  assert.equal(records.length, 1);
  assert.equal(records[0].tool, "mcp__srv__tool");
  assert.deepEqual([...records[0].keys].sort(), ["deeper", "leaf", "more", "surprise"]);
  assert.ok(!JSON.stringify(records).includes(SEED));
});

for (const [name, response] of [
  ["password", { password: "Hunter2-seeded-value" }],
  ["AWS_SECRET_ACCESS_KEY", { AWS_SECRET_ACCESS_KEY: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYSEEDEDVALUE" }],
]) {
  test(`C168: the value of ${name} in an MCP result is masked because each leaf is read as key: value`, async () => {
    const { value } = await mask("mcp__srv__tool", response);
    assert.equal(Object.keys(value)[0], name);
    assert.notEqual(value[name], response[name]);
    assert.ok(!JSON.stringify(value).includes("Hunter2-seeded-value"));
    assert.ok(!JSON.stringify(value).includes("SEEDEDVALUE"));
  });
}

test("C168: after a result of an unknown shape with a token as its key the record holds no token and no value", async () => {
  const records = [];
  await mask("mcp__srv__tool", { [SEED]: { password: "Hunter2-seeded-value" } }, { onUnknown: async (record) => records.push(record) });
  const written = JSON.stringify(records);
  assert.ok(!written.includes(SEED));
  assert.ok(!written.includes("Hunter2-seeded-value"));
});
