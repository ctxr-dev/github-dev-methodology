import assert from "node:assert/strict";
import { test } from "node:test";
import { crashedFiles, executedByFile, failingTests, parseJunit } from "./lib/junit.mjs";

const REPORT = `<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="tests/a/crash.test.mjs" time="0.131900" classname="test" file="/work/tests/a/crash.test.mjs" failure="test failed">
		<failure type="testCodeFailure" message="test failed">
[Error: test failed] { code: 'ERR_TEST_FAILURE', exitCode: 1, signal: null }
		</failure>
	</testcase>
	<testcase name="tests/a/empty.test.mjs" time="0.128198" classname="test" file="/work/tests/a/empty.test.mjs"/>
	<testcase name="top > weird &lt;name> &amp; &quot;quoted&quot;" time="0.000920" classname="test" file="/work/tests/a/x.test.mjs" failure="Expected values to be strictly equal:&#10;&#10;1 !== 2&#10;">
		<failure type="testCodeFailure" message="Expected values to be strictly equal:&#10;&#10;1 !== 2">
Error [ERR_TEST_FAILURE]: Expected values to be strictly equal
		</failure>
	</testcase>
	<testsuite name="suite one" time="0.000900" disabled="0" errors="0" tests="2" failures="1" skipped="0">
		<testcase name="case one" time="0.000116" classname="suite one" file="/work/tests/a/x.test.mjs"/>
		<testcase name="case two fails" time="0.000518" classname="suite one" file="/work/tests/a/x.test.mjs" failure="boom">
			<failure type="testCodeFailure" message="boom">
Error [ERR_TEST_FAILURE]: boom
			</failure>
		</testcase>
		<testcase name="case three" time="0.000100" classname="suite one" file="/work/tests/a/x.test.mjs">
			<skipped type="skipped" message="not today"/>
		</testcase>
	</testsuite>
	<!-- tests 6 -->
</testsuites>
`;

test("every testcase is read with its name, suite, file, outcome and decoded message", () => {
  const cases = parseJunit(REPORT);
  assert.deepEqual(cases.map(({ name, classname, failed, skipped }) => ({ name, classname, failed, skipped })), [
    { name: "tests/a/crash.test.mjs", classname: "test", failed: true, skipped: false },
    { name: "tests/a/empty.test.mjs", classname: "test", failed: false, skipped: false },
    { name: 'top > weird <name> & "quoted"', classname: "test", failed: true, skipped: false },
    { name: "case one", classname: "suite one", failed: false, skipped: false },
    { name: "case two fails", classname: "suite one", failed: true, skipped: false },
    { name: "case three", classname: "suite one", failed: false, skipped: true },
  ]);
  assert.equal(cases[2].message, "Expected values to be strictly equal:\n\n1 !== 2\n");
  assert.equal(cases[2].file, "/work/tests/a/x.test.mjs");
});

test("a report with no testcase reads as no case and a report that is not XML reads as no case", () => {
  assert.deepEqual(parseJunit('<?xml version="1.0"?><testsuites></testsuites>'), []);
  assert.deepEqual(parseJunit(""), []);
  assert.deepEqual(parseJunit("not xml at all"), []);
});

test("a file that failed to load is a crash and its name is not a test", () => {
  const cases = parseJunit(REPORT);
  assert.deepEqual(crashedFiles(cases), ["/work/tests/a/crash.test.mjs"]);
  assert.deepEqual(failingTests(cases).map((entry) => entry.label), [
    'top > weird <name> & "quoted"',
    "suite one > case two fails",
  ]);
});

test("a file with no test inside is a file that checked nothing", () => {
  const executed = executedByFile(parseJunit(REPORT));
  assert.deepEqual([...executed.entries()], [["/work/tests/a/x.test.mjs", 3]]);
  assert.equal(executed.has("/work/tests/a/empty.test.mjs"), false);
  assert.equal(executed.has("/work/tests/a/crash.test.mjs"), false);
});

test("a skipped test is not counted as executed", () => {
  const cases = parseJunit(REPORT).filter((entry) => entry.name === "case three");
  assert.equal(executedByFile(cases).size, 0);
});

test("a test that is named like a file but sits below a path of its own is still a test", () => {
  const xml = '<testsuites><testcase name="renders a.mjs" time="0.1" classname="test" file="/w/t/a.test.mjs"/></testsuites>';
  const cases = parseJunit(xml);
  assert.deepEqual(crashedFiles(cases), []);
  assert.equal(executedByFile(cases).get("/w/t/a.test.mjs"), 1);
});

const NODE_FAILURE = (type, body) => `<failure type="${type}" message="boom">\n${body}\n</failure>`;
const WRAPPER = (cause) => `[Error [ERR_TEST_FAILURE]: boom] {\n  code: 'ERR_TEST_FAILURE',\n  failureType: 'testCodeFailure',\n  cause: ${cause}\n}`;
const SUBTEST_WRAPPER = (cause) => `Error [ERR_TEST_FAILURE]: boom\n    at TestContext.&lt;anonymous> (file:///w/t/x.test.mjs:1:1) {\n  code: 'ERR_TEST_FAILURE',\n  failureType: 'testCodeFailure',\n  cause: ${cause}\n}`;
const TIMEOUT_BODY = "[Error [ERR_TEST_FAILURE]: test timed out after 30ms] { code: 'ERR_TEST_FAILURE', failureType: 'testTimeoutFailure', cause: 'test timed out after 30ms' }";
const ASSERTION = "AssertionError [ERR_ASSERTION]: 1 !== 2\n      at x (file:///w/t/x.test.mjs:1:1) {\n    code: 'ERR_ASSERTION'\n  }";

const FAILURES = [
  ["asserts", NODE_FAILURE("testCodeFailure", WRAPPER(ASSERTION))],
  ["asserts in a subtest", NODE_FAILURE("testCodeFailure", SUBTEST_WRAPPER(ASSERTION))],
  ["times out", NODE_FAILURE("testTimeoutFailure", TIMEOUT_BODY)],
  ["reads an undeclared name", NODE_FAILURE("testCodeFailure", WRAPPER("ReferenceError [Error]: HOME is not defined\n      at x (file:///w/t/x.test.mjs:1:1)"))],
  ["reads a null", NODE_FAILURE("testCodeFailure", WRAPPER("TypeError [Error]: Cannot read properties of null\n      at x (file:///w/t/x.test.mjs:1:1)"))],
  ["throws a string", NODE_FAILURE("testCodeFailure", "[Error [ERR_TEST_FAILURE]: plain] { code: 'ERR_TEST_FAILURE', failureType: 'testCodeFailure', cause: 'plain' }")],
  ["forges the code", NODE_FAILURE("testCodeFailure", WRAPPER("Error: fake\n      at x (file:///w/t/x.test.mjs:1:1) {\n    code: 'ERR_ASSERTION'\n  }"))],
  ["quotes the words", NODE_FAILURE("testCodeFailure", WRAPPER("Error: AssertionError [ERR_ASSERTION]: pretend\n      at x (file:///w/t/x.test.mjs:1:1)"))],
  ["wraps an assertion", NODE_FAILURE("testCodeFailure", WRAPPER("Error: wrapped\n      at x (file:///w/t/x.test.mjs:1:1) {\n    [cause]: AssertionError [ERR_ASSERTION]: inner\n  }"))],
];

test("a failure is an assertion only when the error that the test threw is an AssertionError, and a timeout is read from its failure type", () => {
  const body = FAILURES.map(([name, failure]) => `<testcase name="${name}" time="0.1" classname="test" file="/w/t/x.test.mjs" failure="boom">${failure}</testcase>`);
  const cases = parseJunit(`<testsuites>${body.join("")}<testcase name="passes" time="0.1" classname="test" file="/w/t/x.test.mjs"/></testsuites>`);
  const kind = (item) => (item.assertion ? "assertion" : item.timeout ? "timeout" : "other");
  assert.deepEqual(Object.fromEntries(cases.map((item) => [item.name, kind(item)])), {
    asserts: "assertion",
    "asserts in a subtest": "assertion",
    "times out": "timeout",
    "reads an undeclared name": "other",
    "reads a null": "other",
    "throws a string": "other",
    "forges the code": "other",
    "quotes the words": "other",
    "wraps an assertion": "other",
    passes: "other",
  });
});

test("a failure with no body, and a failure that only names the type in its message, read as neither an assertion nor a timeout", () => {
  const bare = '<testcase name="bare" time="0.1" classname="test" file="/w/t/x.test.mjs" failure="testTimeoutFailure"/>';
  const named = '<testcase name="named" time="0.1" classname="test" file="/w/t/x.test.mjs" failure="testTimeoutFailure"><failure type="testCodeFailure" message="testTimeoutFailure">\nplain\n</failure></testcase>';
  const cases = parseJunit(`<testsuites>${bare}${named}</testsuites>`);
  assert.deepEqual(cases.map((item) => [item.failed, item.assertion, item.timeout]), [[true, false, false], [true, false, false]]);
});
