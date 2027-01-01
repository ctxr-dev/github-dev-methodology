import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const WHO = Object.freeze({ home: "/Users/pat", user: "pat" });
const MARKERS = ["ACMECORP", "LEDGERX", "payroll", "alice", "other-person", "fileserver", "colleague"];
const outputOf = (output, who = WHO) => buildBundle({ failing: { command: "calmer doctor", output } }, { who }).failing.output;
const commandOf = (command, who = WHO) => buildBundle({ failing: { command, output: "" } }, { who }).failing.command;
const noMarker = (text, what) => MARKERS.forEach((marker) => assert.equal(text.includes(marker), false, `${what}: ${marker} in ${text}`));

const FOLDERS = ["Dropbox (ACMECORP)", "Pat's ACMECORP", "R&D ACMECORP", "Données ACMECORP", "客户ACMECORP", "📁 ACMECORP", "own [ACMECORP]", "clients#ACMECORP", "Acme; ACMECORP", "Acme, ACMECORP", "My\\ ACMECORP", "k=ACMECORP", "ACMECORP~old", "OneDrive - ACMECORP"];

test("R5-OU-12: a folder name with a bracket, an apostrophe, an ampersand or a letter outside ASCII is hidden whole, under the home or not", () => {
  for (const folder of FOLDERS) {
    for (const base of ["/Users/pat", "~", "/mnt/disk"]) {
      const place = `${base}/${folder}/LEDGERX`;
      const shapes = [`ls: ${place}/nope: No such file or directory`, `Error: ENOENT, open '${place}/nope.txt'`, `at f (${place}/y.mjs:1:5)`, `cannot read ${place}/y.mjs: denied`, `at file://${place.replace("~", "")}/y.mjs:1`, `cwd=${place}`];
      for (const shape of shapes) noMarker(outputOf(shape), shape);
    }
  }
});

test("R5-OU-12: the words around such a path stay readable", () => {
  assert.equal(outputOf("ls: /mnt/R&D ACMECORP/LEDGERX/nope: No such file or directory"), "ls: <path>: No such file or directory");
  assert.equal(outputOf("open '/mnt/Pat's ACMECORP/LEDGERX/nope.txt' failed"), "open '<path>' failed");
  assert.equal(outputOf("see /mnt/Dropbox (ACMECORP)/LEDGERX/a and (b) now"), "see <path> and (b) now");
});

test("R5-OU-11: the home is replaced only as a whole path part, so a path that merely holds it loses every folder name", () => {
  const who = { home: "/home/alex", user: "alex" };
  const shapes = ["/data/home/alex/clients/ACMECORP/ledger/x.cjs:1", "at file:///data/home/alex/clients/ACMECORP/LEDGERX/x.mjs:3:9", "/export/home/alex/clients/ACMECORP/LEDGERX", "at /Volumes/Data/home/alex/clients/ACMECORP/LEDGERX/x.js:3:9"];
  for (const shape of shapes) noMarker(outputOf(shape, who), shape);
  for (const shape of ["/Users/pat2/ACMECORP/LEDGERX/x", "/Users/pat.bak/ACMECORP/LEDGERX/x", "/Users/pat-old/ACMECORP/LEDGERX/x", "/Volumes/Data/Users/pat/ACMECORP/LEDGERX/x.js:3:9"]) noMarker(outputOf(shape), shape);
});

test("R5-OU-11: a symlinked home is also hidden by its real path, and the private prefix of a temporary folder counts as the same home", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "calmer-home-")));
  try {
    mkdirSync(join(root, "real", "alex", "ACMECORP", "LEDGERX"), { recursive: true });
    symlinkSync(join(root, "real", "alex"), join(root, "link"));
    const who = { home: join(root, "link"), user: "alexander" };
    const printed = join(root, "real", "alex");
    for (const shape of [`at ${printed}/ACMECORP/LEDGERX/x.cjs:1`, `cwd=${printed}`, `ls: ${printed}/ACMECORP/LEDGERX/nope: No such file`]) {
      const text = outputOf(shape, who);
      noMarker(text, shape);
      assert.equal(text.includes(root), false, shape);
    }
    assert.equal(outputOf(`cwd=${printed}`, who), "cwd=~");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const text = outputOf("cwd=/private/var/tmp/alex then /private/var/tmp/alex/ACMECORP/x", { home: "/var/tmp/alex", user: "alexander" });
  assert.equal(text, "cwd=~ then <path>");
  assert.equal(outputOf("cwd=/var/tmp/bob then /var/tmp/bob/ACMECORP/x", { home: "/private/var/tmp/bob", user: "robert" }), "cwd=~ then <path>");
});

test("R5-OU-13: a relative path that starts with ./ or ../, and a path with a shell variable or ~name in front, is hidden", () => {
  const shapes = ["Error: ENOENT, open '../../client/ACMECORP/payroll/x.js'", "open ./ACMECORP/LEDGERX/x.js now", "cat ../alice/ACMECORP/LEDGERX/notes.md", "cat $HOME/clients/ACMECORP/LEDGERX/notes.md", "cat ${HOME}/clients/ACMECORP/LEDGERX/notes.md", "see ~other-person/ACMECORP/ledger/books.csv", "cat $PWD/ACMECORP/LEDGERX/x", "cat %USERPROFILE%\\ACMECORP\\LEDGERX\\x.txt", "cat $HOME/ACMECORP", "cd %USERPROFILE%\\ACMECORP"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("run ./build.sh now"), "run <path> now");
  assert.equal(outputOf("in ../../client/payroll/x.js:3:4 it broke"), "in <path>:3:4 it broke");
});

test("R5-OU-13: a relative path with two or more slashes and no marker in front is hidden, one with a single slash is a stated limit", () => {
  noMarker(outputOf("fatal: pathspec 'clients/ACMECORP/payroll/nope.js' did not match any files"), "pathspec");
  noMarker(outputOf("FAIL clients/ACMECORP/LEDGERX/a.test.js"), "FAIL");
  assert.equal(outputOf("at Module._compile (node:internal/modules/cjs/loader:1554:14)"), "at Module._compile (node:internal/modules/cjs/loader:1554:14)");
  assert.equal(outputOf("see https://github.com/ctxr-dev/calmer/issues/7 now"), "see https://github.com/ctxr-dev/calmer/issues/7 now");
  assert.equal(outputOf("Content-Type: application/json"), "Content-Type: application/json");
});

test("R5-OU-13: a Windows drive path with either slash or doubled slashes, and a UNC path, are hidden whole", () => {
  const shapes = ["at C:\\Users\\pat\\clients\\ACMECORP\\payroll\\src\\x.js:3:9", "at C:/Users/pat/clients/ACMECORP/payroll/x.js:3:9", "at C:\\\\Users\\\\pat\\\\clients\\\\ACMECORP\\\\x.js:3:9", "run C:\\Program Files\\ACMECORP\\LEDGERX\\a.exe now", "open \\\\fileserver\\share\\ACMECORP\\payroll\\x.js", "open \\\\\\\\fileserver\\\\share\\\\ACMECORP\\\\x.js", "open //fileserver/share/ACMECORP/x.js", "cwd D:\\work\\ACMECORP\\LEDGERX"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
  assert.equal(outputOf("at C:\\Users\\pat\\a\\b.js:3:9"), "at <path>:3:9");
  const winHome = { home: "C:\\Users\\pat", user: "pat" };
  assert.equal(outputOf("cwd=C:\\Users\\pat and C:\\Users\\pat\\ACMECORP\\x", winHome), "cwd=~ and <path>");
  assert.equal(outputOf("a C:/Users/pat b and C:\\\\Users\\\\pat c", winHome), "a ~ b and ~ c");
});

test("R5-OU-13: a path after a colon in a list or a remote address is hidden", () => {
  const shapes = ["scp pat@build:/srv/ACMECORP/LEDGERX/out.tgz .", "NODE_PATH=/opt/ACMECORP/node_modules:/opt/LEDGERX/node_modules", "PATH=/usr/bin:/home/x/ACMECORP/bin:/home/x/LEDGERX/bin"];
  for (const shape of shapes) noMarker(outputOf(shape), shape);
});

test("R5-OU-13: a path with escaped slashes of a JSON string is hidden", () => {
  noMarker(outputOf('{"file":"\\/tmp\\/x\\/Users\\/pat\\/clients\\/ACMECORP\\/LEDGERX\\/a.js"}'), "json");
});

test("the same forms are hidden in the command and a path in a sentence still gives one marker", () => {
  noMarker(commandOf("calmer work ../alice/ACMECORP/LEDGERX/brief.md C:\\Users\\pat\\ACMECORP\\x.md"), "command");
  assert.equal(commandOf("calmer work ./a/b.md --note hi"), "calmer work <path> --note hi");
});
