import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../canary/harness.mjs";
import { approvedItems, avoidedTerms, lintHits } from "../init/lib/copy-lint.mjs";

const DIR = join(ROOT, "plugins/calmer/skills/calmer/scripts/core/contribute");
const AGENT_INSTRUCTIONS = "start.mjs";
const SENTENCE = /(["`])((?:\\.|(?!\1).)*?)\1/g;
const MIN_WORDS = 5;
const REFUSALS = Object.freeze({
  "RV-1082": ["entry.mjs", (text) => text.replace("{reason}", "${found.reason}")],
  "RV-1083": ["private-strings.mjs", (text) => text],
  "RV-1084": ["push-scan.mjs", (text) => text],
  "RV-1085": ["push-scan.mjs", (text) => text],
});

const words = (text) => text.split(/\s+/).filter((word) => /[A-Za-z]{2}/.test(word)).length;
const sourceOf = (file) => readFileSync(join(DIR, file), "utf8");
const terms = () => avoidedTerms().filter((term) => /^[A-Za-z][A-Za-z -]*$/.test(term));

function sentencesOf(file) {
  const found = new Map();
  readFileSync(join(DIR, file), "utf8").split("\n").forEach((line, index) => {
    for (const match of line.matchAll(SENTENCE)) {
      const text = match[2].replace(/\$\{[^}]*\}/g, "X");
      if (words(text) >= MIN_WORDS && / /.test(text)) found.set(`${file}:${index + 1}`, text);
    }
  });
  return found;
}

test("the avoided words are read, so the lint below judges something", () => {
  assert.ok(terms().length > 40);
});

test("no sentence in the contribute code uses an avoided word, except the instruction text for the agent", () => {
  const texts = new Map();
  for (const file of readdirSync(DIR).filter((name) => name.endsWith(".mjs") && name !== AGENT_INSTRUCTIONS)) {
    for (const [where, text] of sentencesOf(file)) texts.set(where, text);
  }
  assert.ok(texts.size > 30);
  assert.deepEqual(lintHits(texts, terms()), []);
});

test("the lint finds an avoided word in a refusal line", () => {
  const old = new Map([["flow", "calmer: a search failed, so nothing is known and the flow stops: X"], ["host", "the address of a code host that only you use"]]);
  assert.deepEqual(lintHits(old, terms()), ["flow: flow", "host: host"]);
});

for (const [id, [file, toSource]] of Object.entries(REFUSALS)) {
  test(`${id}: the approved refusal line is in the code, byte for byte`, () => {
    const approved = approvedItems().get(id);
    assert.ok(approved !== undefined && approved.trim() !== "", `the approved copy has no item ${id}`);
    assert.ok(sourceOf(file).includes(toSource(approved.trim())), `${file} does not hold the approved text of ${id}`);
  });
}
