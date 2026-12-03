import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { DEFAULT_WINDOW, WINDOW_CAP, loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SMALL, baseRule, writeDataset } from "./helpers.mjs";
import { EMPTY_ENV } from "./maskers.mjs";

const REGISTRY = { v: 1, prefixes: { "tkn_": "none" } };
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const LONG_LINE = 262144;

const run = (length, seed) => Array.from({ length }, (_, index) => ALPHABET[(index * 7 + seed) % ALPHABET.length]).join("");

function datasetOf(t, rules) {
  return writeDataset(tmpDir(t, "window-"), { shards: { "1-01.jsonl": rules }, prefixes: REGISTRY });
}

function maskerOf(t, rules) {
  const masker = createMasker({ dataDir: datasetOf(t, rules), env: EMPTY_ENV, ...SMALL });
  t.after(() => masker.close());
  return masker;
}

function windowsOf(t, regexes) {
  const rules = regexes.map((regex, index) => baseRule({ id: `t/rule-${index}`, regex }));
  const { rules: loaded } = loadRules({ dir: datasetOf(t, rules), ...SMALL });
  return rules.map((rule) => loaded.find((item) => item.id === rule.id).window);
}

const REACHES = [
  ["a bounded range", "tkn_[a-z0-9]{16,8000}", 8000],
  ["an exact count", "tkn_[a-z0-9]{5000}", 5000],
  ["a minimum with no maximum", "tkn_[a-z0-9]{4000,}", 4000],
  ["several quantifiers", "tkn_[a-z0-9]{16,2000}\\.[a-z0-9]{16,2000}", 4000],
];

for (const [name, regex, reach] of REACHES) {
  test(`a rule with ${name} gets a window that covers ${reach} characters on both sides`, (t) => {
    const [window] = windowsOf(t, [regex]);
    assert.ok(window.before >= reach, `before is ${window.before}`);
    assert.ok(window.after >= reach, `after is ${window.after}`);
  });
}

test("a rule whose quantifiers fit in the default window keeps the default window", (t) => {
  const windows = windowsOf(t, ["tkn_[a-z0-9]{16,200}", "tkn_[a-z0-9]+", "\\btkn_[a-z0-9]{12}\\b"]);
  assert.deepEqual(windows, [DEFAULT_WINDOW, DEFAULT_WINDOW, DEFAULT_WINDOW]);
});

test("a window stops growing at the cap", (t) => {
  const [window] = windowsOf(t, ["tkn_[a-z0-9]{1,5000000}"]);
  assert.equal(window.before, WINDOW_CAP);
  assert.equal(window.after, WINDOW_CAP + DEFAULT_WINDOW.after);
});

test("a token longer than the default window is masked whole whatever characters follow the window", async (t) => {
  const masker = maskerOf(t, [baseRule({ id: "t/long", regex: "tkn_[A-Za-z0-9+/]{16,8000}" })]);
  for (const join of ["", "/", "+"]) {
    const token = `tkn_${run(3500, 2)}${join}${run(2500, 3)}`;
    assert.equal(await masker.mask(`k=${token} end`), "k=tkn_****... end", `join ${JSON.stringify(join)}`);
  }
});

test("a rule that needs a second segment past the default window still hits", async (t) => {
  const masker = maskerOf(t, [baseRule({ id: "t/two", regex: "tkn_[a-z0-9]{16,4000}\\.[a-z0-9]{16,4000}" })]);
  const token = `tkn_${run(3500, 2)}.${run(3500, 3)}`;
  assert.equal(await masker.mask(`k=${token} end`), "k=tkn_****... end");
});

test("a match that starts far before its literal is masked from its start", async (t) => {
  const masker = maskerOf(t, [baseRule({ id: "t/behind", prefix: undefined, regex: "[a-z0-9]{16,8000}tkn_" })]);
  const head = run(5000, 4);
  const masked = await masker.mask(`k=${head}tkn_ end`);
  assert.equal(masked.includes(head.slice(0, 40)), false);
  assert.equal(masked.startsWith("k=****...("), true);
  assert.equal(masked.endsWith(" end"), true);
});

test("a rule anchored to the start of a line hits its own line next to a very long line", async (t) => {
  const anchored = baseRule({ id: "t/anchored", prefix: undefined, literals: ["enable"], regex: "^\\s*enable\\s+secret\\s+(?<secret>\\S{4,128})", flags: "m" });
  const masker = maskerOf(t, [anchored]);
  const filler = "a".repeat(LONG_LINE);
  assert.equal(await masker.mask(`${filler}\nenable secret hunter22xyz\nrest`), `${filler}\nenable secret ****...(16)\nrest`);
  assert.equal(await masker.mask(`enable secret hunter22xyz\n${filler}`), `enable secret ****...(16)\n${filler}`);
});
