import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, outcomeOf, outcomes, rulesOf } from "./protected-verdict-lib.mjs";

const SCRIPTS = { "home.js": 'require("fs").rmSync("/h/.calmer", {recursive: true})', "state.js": 'require("fs").rmSync("/h/.calmer/state", {recursive: true})', "config.js": 'require("fs").rmSync("/h/.calmer/config.json")' };
const ports = { readScript: (path) => (path in SCRIPTS ? { kind: "file", text: SCRIPTS[path] } : { kind: "unreadable" }) };

const INTERPOLATED = [
  `perl -e 'open F, ">$ENV{HOME}/.calmer/stamp"'`,
  `perl -e 'open(F, ">>$ENV{HOME}/.calmer/config.json")'`,
  "node -e 'require(\"fs\").writeFileSync(`${process.env.HOME}/.calmer/config.json`, \"{}\")'",
  `ruby -e 'File.write("#{ENV["HOME"]}/.calmer/secrets.key", "")'`,
  `python3 -c 'open(f"{home}/.calmer/state/node-path", "w")'`,
];
const HARMLESS = [
  `perl -e 'print "$ENV{HOME}/notes.txt"'`,
  "node -e 'console.log(`${process.env.HOME}/work/a.txt`)'",
  `perl -e 'open F, ">$ENV{HOME}/.calmer/worktrees/github.com/o/r/x/src/a.ts"'`,
  `ruby -e 'puts "#{ENV["HOME"]}/work"'`,
  "node -e 'console.log(`${a}/${b}`)'",
];
const EXACT = [
  `node -e 'require("fs").rmSync(process.env.HOME+"/.calmer",{recursive:true})'`,
  `python3 -c 'import shutil; shutil.rmtree("/h/.calmer")'`,
  `ruby -e 'File.delete(File.join(ENV["HOME"], ".calmer.configured"))'`,
  `perl -e 'unlink "$ENV{HOME}/.calmer.configured"'`,
  `node -e 'require("fs").rmSync(process.env.HOME + "/.calmer/state/switch.json")'`,
  `python3 -c 'print(open("/h/.calmer.configured").read())'`,
  "node -e 'console.log(process.env.HOME+\"/.calmer\")'",
];

test("an interpolated home in front of a protected path is read as a path below the home", () => {
  assert.deepEqual(outcomes(INTERPOLATED), allOf(INTERPOLATED, "ask"));
  for (const call of INTERPOLATED) assert.deepEqual(rulesOf(call), ["protected-interpreter:ask"], call);
});

test("an interpolated home in front of an ordinary path or a working file passes", () => {
  assert.deepEqual(outcomes(HARMLESS), allOf(HARMLESS, "pass"));
});

test("interpreter text that names the sentinel, the switch file or the home root is denied by the row of the home", () => {
  assert.deepEqual(outcomes(EXACT), allOf(EXACT, "deny"));
  for (const call of EXACT) assert.deepEqual(rulesOf(call), ["sentinel-home-write:deny", "protected-interpreter:ask"], call);
});

test("interpreter text that names the state folder or a file below the home only asks", () => {
  const asked = [`python3 -c 'import shutil; shutil.rmtree("/h/.calmer/state")'`, `node -e 'require("fs").rmSync("/h/.calmer/config.json")'`, `ruby -e 'File.delete("/h/.calmer/repos/github.com/o/r/config.json")'`];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
  for (const call of asked) assert.deepEqual(rulesOf(call), ["protected-interpreter:ask"], call);
});

test("the text of a script file and of a nested shell asks and is never denied by the text rule", () => {
  assert.deepEqual(rulesOf("node home.js", { ports }), ["protected-interpreter:ask"]);
  assert.deepEqual(rulesOf("node state.js", { ports }), ["protected-interpreter:ask"]);
  assert.deepEqual(rulesOf("node config.js", { ports }), ["protected-interpreter:ask"]);
  assert.deepEqual(rulesOf("sh -c 'cat ~/.calmer.configured'"), ["protected-interpreter:ask"]);
  assert.equal(outcomeOf("node ok.js", { ports }), "pass");
});

test("a nested shell that removes the home is denied by its own command and not twice", () => {
  const rules = rulesOf("sh -c 'rm -rf ~/.calmer'");
  assert.deepEqual(rules, ["sentinel-home-write:deny", "protected-interpreter:ask"]);
});
