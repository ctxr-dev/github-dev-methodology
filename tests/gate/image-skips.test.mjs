import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SKIP_REPORTER, excuseSkips, loadImageSkips, skippedTests } from "../tools/gate/image-skips.mjs";
import { legEntry } from "../tools/gate/matrix.mjs";
import { put, tempDir } from "./helpers.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const imageSkips = loadImageSkips();
const [listed] = imageSkips;
const line = (name, file, message) => `${JSON.stringify({ test: name, file, message })}\n`;
const skip = (name, file, message = "m") => ({ test: name, file, message });

test("skippedTests reads the test, the file and the message of each line of the report", () => {
  const text = line("needs the program", "tests/a.test.mjs", "the program is not installed") + line("todo test", "tests/b/c.test.mjs", "later");
  assert.deepEqual(skippedTests(text), [skip("needs the program", "tests/a.test.mjs", "the program is not installed"), skip("todo test", "tests/b/c.test.mjs", "later")]);
});

test("skippedTests drops a line that is not JSON or lacks a test, a file or a message, so that its skip stays counted", () => {
  const broken = ["not json", "{", '{"test":"a","message":"m"}', '{"file":"f","message":"m"}', '{"test":"a","file":null,"message":"m"}', '{"test":"a","file":"f"}', '{"test":1,"file":"f","message":"m"}', "[]", "null", ""];
  assert.deepEqual(skippedTests(`${broken.join("\n")}\n${line("kept", "tests/k.test.mjs", "m")}`), [skip("kept", "tests/k.test.mjs")]);
  assert.deepEqual(skippedTests(""), []);
});

test("excuseSkips moves a skip with a listed name in the listed file out of the count and keeps its spec and decision", () => {
  const entry = { name: "unit", total: 9, failed: 0, skipped: 2 };
  const excused = excuseSkips(entry, [skip(listed.test, listed.file, "the program is not installed"), skip("unlisted", listed.file)], imageSkips);
  assert.equal(excused.skipped, 1);
  assert.deepEqual(excused.excused, [{ test: listed.test, message: "the program is not installed", spec: listed.spec, decision: listed.decision }]);
  assert.equal(entry.skipped, 2);
});

test("excuseSkips keeps a skip with a listed name in another file, whatever its message", () => {
  const entry = { name: "unit", total: 9, failed: 0, skipped: 1 };
  for (const file of ["tests/other/not-listed.test.mjs", `x/${listed.file}`, `${listed.file}.bak`, imageSkips.find((item) => item.file !== listed.file).file]) {
    assert.equal(excuseSkips(entry, [skip(listed.test, file, "an unrelated reason in an unrelated file")], imageSkips), entry, file);
  }
});

test("excuseSkips keeps two skips whose names and files are both listed, but not together", () => {
  const twin = imageSkips.find((item) => item !== listed && item.file !== listed.file);
  const entry = { name: "unit", total: 9, failed: 0, skipped: 2 };
  assert.equal(excuseSkips(entry, [skip(listed.test, twin.file), skip(twin.test, listed.file)], imageSkips), entry);
});

test("excuseSkips returns the entry unchanged when nothing skipped or nothing is listed", () => {
  const entry = { name: "unit", total: 9, failed: 0, skipped: 0 };
  assert.equal(excuseSkips(entry, [skip(listed.test, listed.file)], imageSkips), entry);
  const skipping = { ...entry, skipped: 1 };
  assert.equal(excuseSkips(skipping, [skip("unlisted", listed.file)], imageSkips), skipping);
  assert.equal(excuseSkips(skipping, [skip(listed.test, listed.file)], []), skipping);
});

const FIRST = [
  'import { describe, test } from "node:test";',
  'test("passes", () => {});',
  'test("skipped by reason", { skip: "no program" }, () => {});',
  'test("todo", { todo: "later" }, () => {});',
  'test("skipped at run time", (t) => { t.skip("not here"); });',
  'describe("suite", () => { test("nested skip", { skip: true }, () => {}); test("nested pass", () => {}); });',
].join("\n");
const SECOND = 'import { test } from "node:test";\ntest("skipped by reason", { skip: "other file" }, () => {});\n';

test("the skip reporter, paired with a junit reporter as a step pairs them, names each skipped test with its file under the run folder", () => {
  const dir = tempDir("skip-reporter-");
  put(dir, "tests/nested/first.test.mjs", FIRST);
  put(dir, "tests/second.test.mjs", SECOND);
  const out = join(dir, "skips.jsonl");
  const options = [`--test-reporter=${SKIP_REPORTER}`, `--test-reporter-destination=${out}`, "--test-reporter=junit", `--test-reporter-destination=${join(dir, "report.xml")}`];
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_TEST_CONTEXT"));
  const result = spawnSync(process.execPath, ["--test", "tests/nested/first.test.mjs", "tests/second.test.mjs"], { cwd: dir, env: { ...env, NODE_OPTIONS: options.join(" ") }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const order = (items) => items.sort((a, b) => `${a.file} ${a.test}`.localeCompare(`${b.file} ${b.test}`));
  assert.deepEqual(order(skippedTests(readFileSync(out, "utf8"))), [
    skip("nested skip", "tests/nested/first.test.mjs", "true"),
    skip("skipped at run time", "tests/nested/first.test.mjs", "not here"),
    skip("skipped by reason", "tests/nested/first.test.mjs", "no program"),
    skip("todo", "tests/nested/first.test.mjs", "later"),
    skip("skipped by reason", "tests/second.test.mjs", "other file"),
  ]);
  assert.match(readFileSync(join(dir, "report.xml"), "utf8"), /<testcase /);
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
  const excused = [{ test: listed.test, message: "m", spec: listed.spec, decision: listed.decision }];
  const steps = [{ name: "unit", total: 5, failed: 0, skipped: 0, excused }, { name: "e2e", total: 3, failed: 0, skipped: 0 }];
  const report = { node: "22.23.5", arch: "arm64", problems: [], steps };
  assert.deepEqual(legEntry({ name: "node22", image: "sha256:abc", report }).excused, excused);
  assert.equal("excused" in legEntry({ name: "node22", report: { ...report, steps: steps.map(({ excused: _, ...rest }) => rest) } }), false);
});
