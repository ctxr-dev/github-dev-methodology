import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverNames, runChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const check = (body) => `export async function doctorChecks(ports) {\n${body}\n}\n`;
const folder = (t, files) => writeFiles(tmpDir(t, "doctor-discover-"), files);
const run = (dir, ports = {}, extra = {}) => runChecks({ dir, ports, bridge: {}, ...extra });

test("every file of the checks folder is found by its name, in name order, with no list to edit", async (t) => {
  const dir = folder(t, {
    "b-two.mjs": check('return [{ id: "two", level: "ok", message: `two sees ${ports.marker}` }];'),
    "a-one.mjs": check('return { id: "one", level: "warn", message: "one line, not a list" };'),
    "notes.txt": "not a check",
  });
  assert.deepEqual(discoverNames(dir), ["a-one", "b-two"]);
  const { lines } = await run(dir, { marker: "x" });
  assert.deepEqual(lines.map((line) => [line.id, line.level, line.message]), [["one", "warn", "one line, not a list"], ["two", "ok", "two sees x"]]);
});

test("a check that has nothing to say returns nothing and adds no line", async (t) => {
  const dir = folder(t, { "a.mjs": check("return null;"), "b.mjs": check("return [];"), "c.mjs": check("return undefined;") });
  assert.deepEqual((await run(dir)).lines, []);
});

test("a file with no doctorChecks and no bridge entry is a red line that names the file", async (t) => {
  const dir = folder(t, { "c-none.mjs": "export const other = 1;\n", "d-ok.mjs": check('return { id: "d", level: "ok", message: "fine" };') });
  const { lines } = await run(dir);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].id, "c-none");
  assert.equal(lines[0].level, "fail");
  assert.match(lines[0].message, /c-none.*doctorChecks/);
  assert.equal(lines[1].level, "ok");
});

test("a bridge entry serves a file that exports no doctorChecks, and the module reaches it", async (t) => {
  const dir = folder(t, { "old.mjs": "export const oldCheck = (ports) => ({ id: 'old', level: 'ok', message: `old ${ports.x}` });\n" });
  const { lines } = await run(dir, { x: 7 }, { bridge: { old: (ports, loaded) => loaded.oldCheck(ports) } });
  assert.deepEqual(lines, [{ id: "old", level: "ok", message: "old 7" }]);
});

test("a file that exports doctorChecks wins over its bridge entry", async (t) => {
  const dir = folder(t, { "new.mjs": check('return { id: "new", level: "ok", message: "own" };') });
  const { lines } = await run(dir, {}, { bridge: { new: () => ({ id: "bridge", level: "fail", message: "never" }) } });
  assert.deepEqual(lines.map((line) => line.id), ["new"]);
});

test("a check that throws is one red line and the others still run", async (t) => {
  const dir = folder(t, { "a-boom.mjs": check('throw new Error("disk on fire");'), "b-fine.mjs": check('return { id: "b", level: "ok", message: "fine" };'), "c-load.mjs": "throw new Error('does not load');\n" });
  const { lines } = await run(dir);
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["a-boom", "fail"], ["b", "ok"], ["c-load", "fail"]]);
  assert.match(lines[0].message, /a-boom.*disk on fire/);
  assert.match(lines[2].message, /c-load.*does not load/);
});

test("a line that is not valid is a red line that names the file and what is wrong", async (t) => {
  const bad = [
    ['return [{ level: "ok", message: "no id" }];', /id/],
    ['return [{ id: "x", level: "green", message: "m" }];', /level/],
    ['return [{ id: "x", level: "error", message: "m" }];', /level/],
    ['return [{ id: "x", level: "ok", message: "" }];', /message/],
    ['return [{ id: "x", level: "ok", message: "m", details: "no list" }];', /details/],
    ['return ["text"];', /object/],
    ['return 5;', /object/],
  ];
  for (const [body, expected] of bad) {
    const dir = folder(t, { "a.mjs": check(body) });
    const { lines } = await run(dir);
    assert.equal(lines.length, 1, body);
    assert.equal(lines[0].level, "fail", body);
    assert.match(lines[0].message, /a/, body);
    assert.match(lines[0].message, expected, body);
  }
});

test("only id, level, message and details survive from a line", async (t) => {
  const dir = folder(t, { "a.mjs": check('return { id: "x", level: "ok", message: "m", details: ["d"], lines: ["hidden"], secret: "no" };') });
  assert.deepEqual((await run(dir)).lines, [{ id: "x", level: "ok", message: "m", details: ["d"] }]);
});

test("doctorNeeds skips a check while a needed part is missing and says why", async (t) => {
  const dir = folder(t, { "a-gh.mjs": `export const doctorNeeds = ["change-host"];\n${check('return { id: "gh", level: "ok", message: "github line" };')}`, "b-all.mjs": check('return { id: "b", level: "ok", message: "always" };') });
  const off = await run(dir, { requires: (names) => ({ active: false, inert: true, reason: `needs ${names.join(", ")}` }) });
  assert.deepEqual(off.lines.map((line) => line.id), ["b"]);
  assert.deepEqual(off.skipped, [{ name: "a-gh", reason: "needs change-host" }]);
  const on = await run(dir, { requires: () => ({ active: true }) });
  assert.deepEqual(on.lines.map((line) => line.id), ["gh", "b"]);
  assert.deepEqual(on.skipped, []);
  const blind = await run(dir, {});
  assert.deepEqual(blind.skipped.map((entry) => entry.name), ["a-gh"]);
  assert.match(blind.skipped[0].reason, /change-host/);
});

test("a malformed doctorNeeds is a red line and the check does not run", async (t) => {
  const dir = folder(t, { "a.mjs": `export const doctorNeeds = "change-host";\n${check('return { id: "a", level: "ok", message: "ran" };')}` });
  const { lines } = await run(dir, { requires: () => ({ active: true }) });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].level, "fail");
  assert.match(lines[0].message, /doctorNeeds/);
});
