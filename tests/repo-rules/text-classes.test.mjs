import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS, readSources, scriptFiles } from "./lib/files.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const CLASS_MODULE = `${SCRIPTS}/core/text-classes.mjs`;
const GUARDED_NAMES = ["text-classes.mjs", "posted-text.mjs", "refname.mjs"];
const PROPERTY_ESCAPE = /(?:\\|\\u005[cC]|\\u\{5[cC]\})[pP]\{/;

const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
const at = (path) => `${SCRIPTS}/${path}`;
const slice = (entries) => new Map(Object.entries(entries).map(([path, source]) => [at(path), source]));

function textClassProblems(files) {
  const problems = [];
  if (!files.has(CLASS_MODULE)) problems.push(`${CLASS_MODULE} does not exist`);
  for (const [path, source] of files) {
    if (path.startsWith(`${SCRIPTS}/`) && GUARDED_NAMES.includes(baseName(path)) && PROPERTY_ESCAPE.test(source)) {
      problems.push(`${path} uses a Unicode property escape`);
    }
  }
  return problems.sort();
}

const CLEAN = { "core/text-classes.mjs": "export const classify = () => 'Lu';\n" };

test("text-classes.mjs exists and no guarded file of the repository uses a Unicode property escape", () => {
  assert.deepEqual(textClassProblems(readSources(REPO_ROOT, scriptFiles(REPO_ROOT))), []);
});

test("a property escape in refname.mjs fails the rule and names the file", () => {
  const found = textClassProblems(slice({ ...CLEAN, "core/refname.mjs": "const letters = /\\p{L}+/u;\n" }));
  assert.deepEqual(found, [`${at("core/refname.mjs")} uses a Unicode property escape`]);
});

test("each of the three guarded files is checked, by name, wherever it sits below the scripts", () => {
  const found = textClassProblems(slice({
    "core/text-classes.mjs": "const a = /\\p{Cc}/u;\n",
    "core/posted-text.mjs": "const b = /\\P{L}/u;\n",
    "providers/github/refname.mjs": "const c = new RegExp('\\\\p{Lu}', 'u');\n",
  }));
  assert.deepEqual(found, [
    `${at("core/posted-text.mjs")} uses a Unicode property escape`,
    `${at("core/text-classes.mjs")} uses a Unicode property escape`,
    `${at("providers/github/refname.mjs")} uses a Unicode property escape`,
  ]);
});

test("a backslash written as a unicode escape does not hide the property escape", () => {
  const found = textClassProblems(slice({ ...CLEAN, "core/refname.mjs": "const s = '\\u005cp{L}';\nconst t = '\\u{5c}p{L}';\n" }));
  assert.deepEqual(found, [`${at("core/refname.mjs")} uses a Unicode property escape`]);
});

test("the rule fails when text-classes.mjs does not exist", () => {
  assert.deepEqual(textClassProblems(slice({ "core/refname.mjs": "export {};\n" })), [`${CLASS_MODULE} does not exist`]);
  assert.deepEqual(textClassProblems(new Map()), [`${CLASS_MODULE} does not exist`]);
});

test("a file that is not one of the three guarded names is out of the rule's reach", () => {
  assert.deepEqual(textClassProblems(slice({ ...CLEAN, "core/other.mjs": "const a = /\\p{L}/u;\n" })), []);
});

test("a name that only resembles a guarded file is not guarded", () => {
  assert.deepEqual(textClassProblems(slice({ ...CLEAN, "core/my-refname.mjs": "const a = /\\p{L}/u;\n", "core/refname.mjs.bak": "const b = /\\p{L}/u;\n" })), []);
});

test("a plain backslash before another letter or a p without a brace is no property escape", () => {
  const source = "const a = /\\d+\\s*\\w/;\nconst b = 'p{L}';\nconst c = '\\\\path';\n";
  assert.deepEqual(textClassProblems(slice({ ...CLEAN, "core/refname.mjs": source })), []);
});

test("the module that exists is found at its one path and only there", () => {
  assert.deepEqual(textClassProblems(slice({ "providers/text-classes.mjs": "export {};\n" })), [`${CLASS_MODULE} does not exist`]);
});
