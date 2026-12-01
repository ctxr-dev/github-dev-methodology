import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorData, doctorExit, humanLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/render.mjs";

const ok = (id, message, details) => ({ id, level: "ok", message, ...(details ? { details } : {}) });
const warn = (id, message) => ({ id, level: "warn", message });
const fail = (id, message) => ({ id, level: "fail", message });

test("a healthy machine prints one line per area and no table", () => {
  const out = humanLines([ok("hooks", "Hooks: ok on Claude"), ok("records", "Records: node, git, gh and ps match your PATH")], {});
  assert.deepEqual(out, ["Hooks: ok on Claude", "Records: node, git, gh and ps match your PATH"]);
});

test("a yellow or red line is a row of one table, red rows first, and its words are plain", () => {
  const out = humanLines([ok("hooks", "Hooks: ok on Claude"), warn("fs", "the lease folder is on Dropbox"), fail("node-path", "The node on the PATH is /a but Calmer recorded /b")], {});
  assert.equal(out[0], "Hooks: ok on Claude");
  const table = out.slice(out.indexOf("| level | check | what to know |"));
  assert.deepEqual(table, ["| level | check | what to know |", "| --- | --- | --- |", "| red | node-path | The node on the PATH is /a but Calmer recorded /b |", "| yellow | fs | the lease folder is on Dropbox |"]);
  assert.ok(out.some((text) => /^Needs attention \(2\)/.test(text)));
});

test("a pipe or a line break in a message cannot break its table row", () => {
  const out = humanLines([fail("x", "first | second\nthird")], {});
  assert.ok(out.includes("| red | x | first \\| second third |"));
});

test("a yellow or red row is shown once and never as a plain line", () => {
  const out = humanLines([warn("w", "only in the table")], {});
  assert.equal(out.filter((text) => text.includes("only in the table")).length, 1);
  assert.ok(out.every((text) => text === "" || text.startsWith("|") || text.startsWith("Needs attention")));
});

test("--all adds the details of every line under it, and a plain run hides them", () => {
  const lines = [ok("hooks", "Hooks: ok on Claude", ["launcher: runs sh -n", "pre stamp: 12 s old"])];
  assert.deepEqual(humanLines(lines, { all: false }), ["Hooks: ok on Claude"]);
  assert.deepEqual(humanLines(lines, { all: true }), ["Hooks: ok on Claude", "  launcher: runs sh -n", "  pre stamp: 12 s old"]);
});

test("--json keeps every line with the three frozen levels and the details", () => {
  const lines = [ok("a", "fine", ["d"]), warn("b", "careful"), fail("c", "broken")];
  assert.deepEqual(doctorData(lines), { checks: [{ id: "a", level: "ok", message: "fine", details: ["d"] }, { id: "b", level: "warn", message: "careful" }, { id: "c", level: "fail", message: "broken" }] });
});

test("doctor exits 1 when a line is red and 0 for yellow alone or nothing", () => {
  assert.equal(doctorExit([ok("a", "m"), warn("b", "m")]), 0);
  assert.equal(doctorExit([]), 0);
  assert.equal(doctorExit([ok("a", "m"), fail("b", "m")]), 1);
});
