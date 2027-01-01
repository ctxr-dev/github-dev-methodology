import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const POSIX = Object.freeze({ home: "/Users/pat", user: "pat" });
const WINDOWS = Object.freeze({ home: "C:\\Users\\pat", user: "pat" });
const MARKERS = ["ACMECORP", "LEDGERX", "secretproj"];
const outputOf = (output, who) => buildBundle({ failing: { command: "calmer doctor", output } }, { who }).failing.output;
const commandOf = (command, who) => buildBundle({ failing: { command, output: "" } }, { who }).failing.command;
const noMarker = (text, what) => MARKERS.forEach((marker) => assert.equal(text.includes(marker), false, `${what}: ${marker} in ${text}`));

function hidden(shapes) {
  for (const shape of shapes) {
    for (const who of [POSIX, WINDOWS]) {
      noMarker(outputOf(shape, who), shape);
      noMarker(commandOf(shape, who), shape);
    }
  }
}

test("R7-SE-9: a path relative to the folder of a drive, with no slash after the colon, is hidden whole", () => {
  hidden(["C:secretproj\\a.js:3", "cannot read D:ACMECORP\\LEDGERX", "at c:secretproj/a.js:3:9", "copy C:ACMECORP LEDGERX\\a.txt", "type 'C:own\\a ACMECORP'"]);
  assert.equal(outputOf("error in C:secretproj\\a.js:3 now", POSIX), "error in <path>:3 now");
});

test("R7-SE-9: a PowerShell variable written in braces is hidden like the plain form", () => {
  hidden(["cd ${env:USERPROFILE}\\secretproj", "open '${Env:APPDATA}\\ACMECORP\\a.js'", "dir ${env:ProgramFiles(x86)}/LEDGERX/bin"]);
  assert.equal(outputOf("cd ${env:USERPROFILE}\\secretproj", POSIX), "cd <path>");
});

test("R7-SE-9: a path whose separators are percent-encoded is hidden like the plain path, once or twice encoded", () => {
  hidden([
    "GET /api?cwd=%2FUsers%2Fpat%2FACMECORP%2FLEDGERX",
    "file=%2fUsers%2fpat%2fsecretproj%2fa.js",
    "open C%3A%5CUsers%5Cpat%5Csecretproj%5Ca.js",
    "%252FUsers%252Fpat%252FACMECORP",
    "url?p=%2Fmnt%2Fdisk%2FLEDGERX%2Fnotes.txt",
    "C%3a%5cACMECORP",
    "https://host.example/x?dir=..%2F..%2Fsecretproj",
  ]);
  assert.equal(outputOf("cwd: %2FUsers%2Fpat", POSIX), "cwd: ~");
});

test("R7-SE-9: text with a percent sign or a colon that names no path stays readable", () => {
  for (const line of ["progress 100% done", "a%20b is a space", "time 12:30 ok", "note: nothing here", "TypeError: x is not a function", "50%2 = 0", "${count} items"]) {
    assert.equal(outputOf(line, POSIX), line, line);
  }
});
