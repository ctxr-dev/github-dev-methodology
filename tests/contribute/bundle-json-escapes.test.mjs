import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const WHO = Object.freeze({ home: "/Users/alice", user: "alice" });
const PRIVATE_FOLDERS = /clients|acme-corp|payroll/;

const failingOutput = (output) =>
  buildBundle({ calmer: { version: "2.0.0" }, failing: { command: "npm test", output } }, { who: WHO, hide: [] }).failing.output;

test("R5-OU-29: a path whose slashes are written as unicode escapes is hidden like the same path with plain slashes", () => {
  for (const escape of ["\\u002f", "\\u002F"]) {
    const written = ["", "tmp", "clients", "acme-corp", "payroll", "x.js"].join(escape);
    const out = failingOutput(`{"file":"${written}"}`);
    assert.equal(out, '{"file":"<path>"}');
  }
});

test("R5-OU-29: a path with doubled backslash escapes inside a JSON string that is inside a JSON string is hidden", () => {
  const out = failingOutput('{"outer":"{\\"file\\":\\"\\\\/tmp\\\\/clients\\\\/acme-corp\\\\/payroll\\\\/x.js\\"}"}');
  assert.doesNotMatch(out, PRIVATE_FOLDERS);
  assert.match(out, /<path>/);
});

test("R5-OU-29: a path whose slashes are written as backslash and slash stays hidden", () => {
  const out = failingOutput('{"file":"\\/tmp\\/work\\/Users\\/alice\\/clients\\/acme-corp\\/payroll\\/x.js"}');
  assert.equal(out, '{"file":"<path>"}');
});
