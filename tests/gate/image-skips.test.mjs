import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { excuseSkips, loadImageSkips, skippedTests } from "../tools/gate/image-skips.mjs";
import { legEntry } from "../tools/gate/matrix.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const imageSkips = loadImageSkips();
const junit = (...cases) => `<testsuites>${cases.join("")}</testsuites>`;
const skippedCase = (name, message) => `<testcase name="${name}" time="0"><skipped type="skipped" message="${message}"/></testcase>`;

test("skippedTests names every skipped test with its message and ignores passed and failed ones", () => {
  const xml = junit(
    '<testcase name="passes" time="1"/>',
    skippedCase("needs the program", "the program is not installed"),
    '<testcase name="fails"><failure message="boom"/></testcase>',
    '<testcase name="todo test"><skipped type="todo" message="later"/></testcase>',
  );
  assert.deepEqual(skippedTests(xml), [
    { test: "needs the program", message: "the program is not installed" },
    { test: "todo test", message: "later" },
  ]);
});

test("skippedTests decodes the XML entities of a test name and of a message", () => {
  assert.deepEqual(skippedTests(junit(skippedCase("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;", "x &amp; y"))), [{ test: `a & b <c> "d" 'e'`, message: "x & y" }]);
});

test("skippedTests finds nothing in a report with no skipped test", () => {
  assert.deepEqual(skippedTests(junit('<testcase name="a"/>', '<testcase name="b"></testcase>')), []);
});

test("excuseSkips moves the listed skips out of the count and keeps their spec and decision", () => {
  const listed = imageSkips[0];
  const entry = { name: "unit", total: 9, failed: 0, skipped: 2 };
  const excused = excuseSkips(entry, [{ test: listed.test, message: "m" }, { test: "unlisted", message: "n" }], imageSkips);
  assert.equal(excused.skipped, 1);
  assert.deepEqual(excused.excused, [{ test: listed.test, message: "m", spec: listed.spec, decision: listed.decision }]);
  assert.equal(entry.skipped, 2);
});

test("excuseSkips returns the entry unchanged when nothing skipped or nothing is listed", () => {
  const entry = { name: "unit", total: 9, failed: 0, skipped: 0 };
  assert.equal(excuseSkips(entry, [{ test: imageSkips[0].test, message: "m" }], imageSkips), entry);
  const skipping = { ...entry, skipped: 1 };
  assert.equal(excuseSkips(skipping, [{ test: "unlisted", message: "m" }], imageSkips), skipping);
  assert.equal(excuseSkips(skipping, [{ test: imageSkips[0].test, message: "m" }], []), skipping);
});

test("every list entry names a reason, a decision, an existing spec and a test file", () => {
  assert.ok(imageSkips.length > 0);
  for (const item of imageSkips) {
    assert.deepEqual(Object.keys(item).sort(), ["decision", "file", "reason", "spec", "test"], item.test);
    assert.match(item.decision, /^D[0-9]+$/, item.test);
    assert.ok(item.reason.length > 10, item.test);
    assert.equal(existsSync(join(ROOT, item.spec)), true, `${item.spec} must exist`);
    assert.equal(existsSync(join(ROOT, item.file)), true, `${item.file} must exist`);
  }
});

test("every listed test name is unique and is the name of exactly one test, in the file that the entry names", () => {
  const names = imageSkips.map(({ test: name }) => name);
  assert.equal(new Set(names).size, names.length);
  const sources = readdirSync(join(ROOT, "tests"), { recursive: true })
    .filter((path) => path.endsWith(".mjs") && !path.startsWith("fixtures"))
    .map((path) => ({ path: `tests/${path}`, text: readFileSync(join(ROOT, "tests", path), "utf8") }));
  for (const item of imageSkips) {
    const holders = sources.filter(({ text }) => text.includes(`"${item.test}"`)).map(({ path }) => path);
    assert.deepEqual(holders.filter((path) => path !== "tests/gate/image-skips.test.mjs"), [item.file], item.test);
  }
});

test("legEntry lists the excused skips of its steps in the entry, and has no excused key when there are none", () => {
  const excused = [{ test: imageSkips[0].test, message: "m", spec: imageSkips[0].spec, decision: imageSkips[0].decision }];
  const steps = [{ name: "unit", total: 5, failed: 0, skipped: 0, excused }, { name: "e2e", total: 3, failed: 0, skipped: 0 }];
  const report = { node: "22.23.5", arch: "arm64", problems: [], steps };
  assert.deepEqual(legEntry({ name: "node22", image: "sha256:abc", report }).excused, excused);
  assert.equal("excused" in legEntry({ name: "node22", report: { ...report, steps: steps.map(({ excused: _, ...rest }) => rest) } }), false);
});
