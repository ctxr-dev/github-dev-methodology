import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { gitRefCheck, PREVIEWS } from "../../plugins/calmer/skills/calmer/scripts/core/naming/check.mjs";
import { BUILT_IN, CARD_OPTIONS, OPTION_IDS, PREFIXED_BRANCH, answerFor, optionOf, renderText, templateOf } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { render } from "../../plugins/calmer/skills/calmer/scripts/core/naming/render.mjs";
import { KINDS } from "../../plugins/calmer/skills/calmer/scripts/core/naming/tokens.mjs";
import { layered } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { ALL, failure, realGit, without } from "./lib/names.mjs";

const cards = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/naming/cards.json"), "utf8"));
const rows = JSON.parse(readFileSync(join(SKILL_DIR, "assets/registry/naming.json"), "utf8"));
const approved = readFileSync(join(REPO_ROOT, "tests/fixtures/copy/approved.md"), "utf8");
const gitAccepts = (name) => gitRefCheck(realGit)(name).ok;

test("the option ids and the cards of each text are fixed", () => {
  assert.deepEqual([...OPTION_IDS], ["calmer", "custom", "calmer-prefixed", "own"]);
  assert.deepEqual([...CARD_OPTIONS.branch], [...OPTION_IDS]);
  assert.deepEqual([...CARD_OPTIONS.title], ["calmer", "custom", "own"]);
  assert.deepEqual([...CARD_OPTIONS.body], ["calmer", "custom", "own"]);
});

test("every card stores its answer, reads back as its option and renders its preview", () => {
  for (const card of cards) {
    const stored = answerFor(card.kind, card.option, card.typed);
    assert.deepEqual(stored, card.answer, `${card.kind}/${card.option}`);
    assert.equal(optionOf(card.kind, stored), card.option, `${card.kind}/${card.option}`);
    assert.equal(renderText(card.kind, stored, ALL), card.preview, `${card.kind}/${card.option}`);
  }
});

test("the prefix card stores the prefixed branch template", () => {
  assert.deepEqual(answerFor("branch", "calmer-prefixed"), { mode: "template", template: "calmer/[<type>/][<key>-]<title:max40>" });
  assert.equal(PREFIXED_BRANCH, "calmer/[<type>/][<key>-]<title:max40>");
  assert.equal(failure(() => answerFor("title", "calmer-prefixed")).code, "unknown-option");
  assert.equal(failure(() => answerFor("body", "calmer-prefixed")).code, "unknown-option");
  assert.equal(failure(() => answerFor("branch", "mine")).code, "unknown-option");
});

test("my pattern stores what the user typed and refuses a pattern that does not parse", () => {
  assert.deepEqual(answerFor("title", "custom", "\\[<key>\\] <title>"), { mode: "template", template: "\\[<key>\\] <title>" });
  assert.equal(failure(() => answerFor("branch", "custom", "<ticket>-<title>")).code, "unknown-name");
  assert.equal(failure(() => answerFor("branch", "custom", "<title><scope>")).code, "touching");
  assert.equal(failure(() => answerFor("title", "custom", undefined)).code, "bad-template");
});

test("one text switches alone", () => {
  const before = { branch: answerFor("branch", "calmer"), title: answerFor("title", "calmer"), body: answerFor("body", "calmer") };
  const after = { ...before, title: answerFor("title", "own") };
  assert.deepEqual(after.title, { mode: "own" });
  assert.deepEqual(after.branch, before.branch);
  assert.deepEqual(after.body, before.body);
  assert.equal(renderText("title", after.title, ALL), null);
  assert.equal(renderText("branch", after.branch, ALL), "feat/ABC-123-handle-empty-password-at-login");
});

test("an absent template means the built-in string and a bad answer is refused", () => {
  for (const kind of KINDS) {
    assert.equal(templateOf(kind, undefined), BUILT_IN[kind]);
    assert.equal(templateOf(kind, { mode: "template" }), BUILT_IN[kind]);
    assert.equal(templateOf(kind, { mode: "own", template: "<title>" }), null);
  }
  assert.equal(BUILT_IN.branch, "[<type>/][<key>-]<title:max40>");
  assert.equal(BUILT_IN.title, "<type>[(<scope>)]: <title>");
  for (const bad of [{ mode: "mine" }, { mode: "template", template: 5 }, "own", 7]) assert.equal(failure(() => templateOf("branch", bad)).code, "bad-answer");
});

test("a description without a key has no work item line", () => {
  const withKey = renderText("body", undefined, ALL);
  const without_ = renderText("body", undefined, without("key"));
  assert.match(withKey, /Summary/);
  assert.match(withKey, /How it was checked/);
  assert.match(withKey, /Work item: ABC-123/);
  assert.match(without_, /Summary/);
  assert.match(without_, /How it was checked/);
  assert.doesNotMatch(without_, /Work item/);
  assert.equal(without_.endsWith("\n\n"), false);
});

test("no built-in pattern or preview carries a Calmer name", () => {
  for (const kind of KINDS) {
    assert.doesNotMatch(BUILT_IN[kind], /calmer/i, kind);
    for (const preview of PREVIEWS) {
      let text = null;
      try {
        text = render(kind, BUILT_IN[kind], preview.values);
      } catch (error) {
        assert.equal(error.code, "missing-value", `${kind} ${preview.label}`);
      }
      if (text !== null) assert.doesNotMatch(text, /calmer/i, `${kind} ${preview.label}`);
    }
  }
});

test("only the prefix card starts with calmer/ and its name passes git", () => {
  for (const card of cards.filter((entry) => entry.kind === "branch" && entry.preview !== null)) {
    assert.equal(card.preview.startsWith("calmer/"), card.option === "calmer-prefixed", card.option);
    if (card.option !== "calmer-prefixed") assert.doesNotMatch(card.preview, /calmer/i, card.option);
    assert.equal(gitAccepts(card.preview), true, card.option);
  }
  for (const card of cards.filter((entry) => entry.kind !== "branch" && entry.preview !== null)) assert.doesNotMatch(card.preview, /calmer/i, `${card.kind}/${card.option}`);
});

test("the four naming rows are separate keys with the stored shape and a safe default", () => {
  assert.deepEqual(rows.map((row) => row.id), ["naming.branch", "naming.title", "naming.body", "naming.key_pattern"]);
  for (const row of rows) assert.deepEqual(compileSchema(row.type)(row.default), [], row.id);
  for (const row of rows.slice(0, 3)) {
    assert.deepEqual(row.default, { mode: "template" }, row.id);
    assert.deepEqual(row.yield, { mode: "own" }, row.id);
    assert.deepEqual(row.layers, ["global", "org", "repo"], row.id);
    assert.notEqual(compileSchema(row.type)({ mode: "mine" }).length, 0, row.id);
    assert.notEqual(compileSchema(row.type)({ mode: "template", extra: 1 }).length, 0, row.id);
    assert.deepEqual(compileSchema(row.type)({ mode: "template", template: "<key>" }), [], row.id);
    assert.deepEqual(compileSchema(row.type)({ mode: "own" }), [], row.id);
  }
  const keyRow = rows[3];
  assert.equal(keyRow.type.type, "string");
  assert.equal(keyRow.default, "[A-Z][A-Z0-9]+-\\d+|#?\\d+");
  assert.equal(JSON.stringify(rows.slice(0, 3)).includes("key_pattern"), false);
  for (const card of cards) assert.equal(JSON.stringify(card.answer).includes("key_pattern"), false);
});

test("each row names a card of the approved copy and the dropped questions stay dropped", () => {
  for (const row of rows.filter((entry) => entry.copy !== null)) assert.match(approved, new RegExp(`^## ${row.copy.replace(".", "\\.")} - `, "m"), row.id);
  assert.doesNotMatch(approved, /My project's form|Team words/);
  assert.deepEqual(rows.map((row) => row.copy), ["Q3.4", "Q3.5", "Q3.6", null]);
});

const layerOf = (scope, set) => ({ v: 2, scope, set });
const ORG_TEMPLATE = Object.freeze({ branch: "[<type>/]<title>", title: "<title>", body: "<title>" });

test("a repository that picks Calmer's pattern keeps it over an organization pattern", () => {
  for (const kind of KINDS) {
    const row = rows.find((entry) => entry.id === `naming.${kind}`);
    const org = layerOf("org:github.com/acme", { [row.id]: answerFor(kind, "custom", ORG_TEMPLATE[kind]) });
    const repo = layerOf("repo:github.com/acme/widgets", { [row.id]: answerFor(kind, "calmer") });
    const { value } = layered([org, repo], row);
    assert.equal(optionOf(kind, value), "calmer", kind);
    assert.equal(templateOf(kind, value), BUILT_IN[kind], kind);
  }
});
