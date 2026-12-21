import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const WHO = Object.freeze({ home: "C:\\Users\\jdoe", user: "jdoe" });
const MARKERS = ["ACMECORP", "LEDGERX", "secretproj"];
const outputOf = (output, who = WHO) => buildBundle({ failing: { command: "calmer doctor", output } }, { who }).failing.output;
const commandOf = (command, who = WHO) => buildBundle({ failing: { command, output: "" } }, { who }).failing.command;
const noMarker = (text, what) => MARKERS.forEach((marker) => assert.equal(text.includes(marker), false, `${what}: ${marker} in ${text}`));

test("R6-SU Windows: a relative path that starts with .\\ or ..\\ is hidden whole like one that starts with ./ or ../", () => {
  const shapes = ["error at .\\ACMECORP\\LEDGERX\\a.js", "error at ..\\ACMECORP\\a.js", "cat .\\secretproj\\a.js now", "error at ..\\..\\ACMECORP\\LEDGERX\\a.js:3:4"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("run .\\build.cmd now"), "run <path> now");
  assert.equal(outputOf("in ..\\..\\client\\payroll\\x.js:3:4 it broke"), "in <path>:3:4 it broke");
});

test("R6-SU Windows: a bare path with two or more backslashes and no marker in front is hidden, one with a single backslash is a stated limit", () => {
  const shapes = ["error at ACMECORP\\LEDGERX\\src\\a.js", "ACMECORP\\LEDGERX\\src\\a.ts(3,4): error TS2304", "error at secretproj\\src\\a.js", "FAIL ACMECORP\\LEDGERX\\a.test.js"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("ACMECORP\\LEDGERX\\src\\a.ts(3,4): error TS2304"), "<path>(3,4): error TS2304");
  assert.equal(outputOf("error at ACMECORP\\a.js"), "error at ACMECORP\\a.js");
});

test("R6-SU Windows: a path that starts with a PowerShell variable is hidden whole like one that starts with %USERPROFILE%", () => {
  const shapes = ["error at $env:USERPROFILE\\ACMECORP\\LEDGERX\\a.js", "error at $env:HOME/secretproj/a.js", "cat $env:USERPROFILE\\secretproj\\a.js now"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("cat $env:USERPROFILE\\secretproj\\a.js now"), "cat <path> now");
  assert.equal(outputOf("the variable $env:PATH is set"), "the variable $env:PATH is set");
});

test("R6-SU Windows: the 8.3 short name next to the home is not cut into a tilde, so the path that follows it is hidden whole", () => {
  const shapes = ["error at C:\\Users\\JDOE~1\\secretproj\\a.js", "error at C:\\Users\\jdoe~2\\ACMECORP\\LEDGERX\\a.js:3:4", "error at C:/Users/JDOE~1/secretproj/a.js", "cd C:\\Users\\JDOE~1\\secretproj", "cd C:/Users/jdoe~1/secretproj"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("error at C:\\Users\\JDOE~1\\secretproj\\a.js"), "error at <path>");
  assert.equal(outputOf("cd C:\\Users\\JDOE~1\\secretproj"), "cd <path>");
  assert.equal(outputOf("cwd=C:\\Users\\jdoe and C:\\Users\\jdoe\\ACMECORP\\x"), "cwd=~ and <path>");
});

test("R6-SU Windows: the same forms are hidden in the command, and words with one backslash or a variable name alone stay", () => {
  assert.equal(commandOf("calmer work ..\\alice\\brief.md $env:USERPROFILE\\ACMECORP\\x.md"), "calmer work <path> <path>");
  assert.equal(outputOf("the path is $env:PATH and 5 \\ 3 is two"), "the path is $env:PATH and 5 \\ 3 is two");
});
