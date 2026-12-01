import assert from "node:assert/strict";
import { test } from "node:test";
import { LONG_TITLE, PREVIEWS, TITLE_LIMIT, checkNaming, gitRefCheck, previewLines } from "../../plugins/calmer/skills/calmer/scripts/core/naming/check.mjs";
import { BUILT_IN, answerFor } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { render } from "../../plugins/calmer/skills/calmer/scripts/core/naming/render.mjs";
import { ALLOWED_BRANCH, realGit } from "./lib/names.mjs";

const refCheck = gitRefCheck(realGit);
const check = (kind, stored, extra = {}) => checkNaming({ kind, stored, refCheck, ...extra });
const custom = (kind, template) => answerFor(kind, "custom", template);
const warned = (kind, template, extra) => check(kind, custom(kind, template), extra).warnings;

test("the four previews are fixed and the long title is long and multi-byte", () => {
  assert.deepEqual(PREVIEWS.map((preview) => preview.label), ["all values", "no key", "no type", "very long title"]);
  assert.ok(Array.from(LONG_TITLE).length > TITLE_LIMIT);
  assert.ok(Buffer.byteLength(LONG_TITLE) > Array.from(LONG_TITLE).length);
  assert.equal(PREVIEWS[1].values.key, undefined);
  assert.equal(PREVIEWS[2].values.type, undefined);
});

test("the built-in branch gives four good previews and parses each back", () => {
  const result = check("branch", undefined);
  assert.equal(result.option, "calmer");
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.warnings, []);
  const [all, noKey, noType, long] = result.previews;
  assert.equal(all.text, "feat/ABC-123-handle-empty-password-at-login");
  assert.equal(noKey.text, "feat/handle-empty-password-at-login");
  assert.equal(noType.text, "ABC-123-handle-empty-password-at-login");
  assert.match(long.text, ALLOWED_BRANCH);
  assert.ok(Buffer.byteLength(long.text) <= 244);
  assert.deepEqual([all.parsed.state, noKey.parsed.state, noType.parsed.state], ["one", "none", "one"]);
  assert.equal(all.parsed.key, "ABC-123");
  assert.equal(previewLines(result)[0], "all values: feat/ABC-123-handle-empty-password-at-login (key ABC-123)");
  assert.equal(previewLines(result)[1], "no key: feat/handle-empty-password-at-login (no key)");
});

test("a missing type is a question for the user and not a failure", () => {
  const result = check("title", undefined);
  assert.deepEqual(result.problems, []);
  assert.equal(result.previews[0].text, "feat(auth): Handle empty password at login");
  assert.equal(result.previews[2].text, null);
  assert.equal(result.previews[2].asks, "needs a value for: type");
  assert.equal(previewLines(result)[2], "no type: needs a value for: type (Calmer will ask)");
  assert.deepEqual(result.warnings, []);
});

test("the built-in description has no work item line in the no key preview", () => {
  const result = check("body", undefined);
  assert.deepEqual(result.problems, []);
  assert.match(result.previews[0].text, /Work item: ABC-123/);
  assert.doesNotMatch(result.previews[1].text, /Work item/);
  assert.equal(result.previews.length, 4);
});

test("a pattern that renders an invalid ref is reported with the preview and the reason", () => {
  const result = check("branch", custom("branch", "<type>/<title>~x"));
  assert.ok(result.problems.length >= 3);
  assert.match(result.problems[0], /^all values: the branch name .* is not valid: /);
  assert.equal(result.previews[0].text, null);
  const fake = (name) => (name.length > 100 ? { ok: false, reason: "boom" } : { ok: true, reason: null });
  const long = checkNaming({ kind: "branch", stored: custom("branch", "<title:max200>"), refCheck: fake });
  assert.deepEqual(long.problems, ["very long title: git does not accept the name: boom"]);
});

test("a long title stays inside the byte limit and git accepts it", () => {
  const result = check("branch", custom("branch", "<title:max9999>"));
  const long = result.previews[3];
  assert.deepEqual(result.problems, []);
  assert.ok(Buffer.byteLength(long.text) <= 244);
  assert.ok(long.text.length > 100);
});

test("two keys in one preview are reported as ambiguous", () => {
  const result = check("branch", undefined, { keyPattern: "[a-z]{4,}" });
  assert.ok(result.problems.some((problem) => /the name holds \d+ keys/.test(problem)));
});

test("a pattern that does not parse and a key pattern that does not compile are problems with no previews", () => {
  const bad = check("branch", { mode: "template", template: "<ticket>-<title>" });
  assert.equal(bad.previews.length, 0);
  assert.match(bad.problems[0], /unknown name: ticket/);
  const key = check("branch", undefined, { keyPattern: "(a+)+" });
  assert.equal(key.previews.length, 0);
  assert.match(key.problems[0], /key pattern/);
});

test("a risky branch pattern gets the listed warnings", () => {
  assert.match(warned("branch", "<key>@<title>")[0], /"@".*not safe in a shell or a web address/);
  assert.deepEqual(warned("branch", "<type>/<key>-<title>"), []);
  assert.match(warned("branch", "<key:lower>-<title>")[0], /lower case/);
  assert.deepEqual(warned("branch", "<key:lower>-<title>", { keyPattern: "[a-zA-Z]+-\\d+" }), []);
  assert.match(warned("branch", "<type>/<title>", { keyRequired: true })[0], /no <key>/);
  assert.deepEqual(warned("branch", "<type>/<key>-<title>", { keyRequired: true }), []);
  assert.match(warned("branch", "feature/<key>_<title>")[0], /underscore/);
  assert.match(warned("branch", "<type>/<key>_<title>", { conventionalBranch: true })[0], /underscore/);
  assert.deepEqual(warned("branch", "<type>/<key>_<title>"), []);
});

test("a risky title pattern gets the listed warnings", () => {
  assert.match(warned("title", "<title>", { mergeStyle: "squash" })[0], /no type: part.*squash/);
  assert.match(warned("title", "<title>", { mergeStyle: "rebase" })[0], /rebase/);
  assert.deepEqual(warned("title", "<type>: <title:max200>", { mergeStyle: "merge" }), []);
  assert.deepEqual(warned("title", "<type>: <title:max200>", { mergeStyle: "squash" }), []);
  assert.match(warned("title", "<type>: <title>")[0], /longer than 256 characters/);
  assert.deepEqual(warned("title", "<type>: <title:max200>"), []);
});

test("the built-in cards give no warnings even when the merge style is squash", () => {
  const extra = { mergeStyle: "squash", keyRequired: true, conventionalBranch: true };
  for (const kind of ["branch", "title", "body"]) assert.deepEqual(check(kind, undefined, extra).warnings, [], kind);
  assert.deepEqual(check("branch", answerFor("branch", "calmer-prefixed"), extra).warnings, []);
});

test("own mode runs no check and never asks git", () => {
  let calls = 0;
  for (const kind of ["branch", "title", "body"]) {
    const result = checkNaming({ kind, stored: answerFor(kind, "own"), refCheck: () => (calls += 1) });
    assert.deepEqual([result.option, result.template, result.previews, result.warnings, result.problems], ["own", null, [], [], []]);
  }
  assert.equal(calls, 0);
});

test("a branch check without a way to ask git is refused", () => {
  assert.throws(() => checkNaming({ kind: "branch", stored: undefined }), TypeError);
});

test("hostile titles give names that git accepts", () => {
  const titles = ["--upload-pack=evil", "../../etc/passwd", "a..b", "x.lock", "@{-1}", "HEAD", "~^:?*[\\", "it's \"quoted\"", "$(touch x)", "`id`", "; rm -rf /", "line1\nline2", "\u202eevil", "\u65e5\u672c\u8a9e", "-", ".", "/", "a".repeat(5000)];
  for (const template of [BUILT_IN.branch, "[<type>/]<title>", "<user>/<title>"]) {
    for (const title of titles) {
      let name = null;
      try {
        name = render("branch", template, { type: "feat", key: "ABC-1", user: "dana", title });
      } catch (error) {
        assert.equal(error.code, "empty-name", `${template} ${JSON.stringify(title)}`);
      }
      if (name === null) continue;
      assert.match(name, ALLOWED_BRANCH, JSON.stringify(title));
      assert.equal(name.startsWith("-"), false, JSON.stringify(title));
      assert.equal(refCheck(name).ok, true, `${template} ${JSON.stringify(name)}`);
    }
  }
});

test("the git check refuses a leading dash without running git and reports git's own words", () => {
  const calls = [];
  const spy = (tool, args) => {
    calls.push(args);
    return { status: 128, stderr: "fatal: no\n", error: null };
  };
  assert.deepEqual(gitRefCheck(spy)("-x"), { ok: false, reason: "the name starts with a dash" });
  assert.equal(calls.length, 0);
  assert.deepEqual(gitRefCheck(spy)("a b"), { ok: false, reason: "fatal: no" });
  assert.deepEqual(calls, [["check-ref-format", "--branch", "a b"]]);
  assert.deepEqual(gitRefCheck(() => ({ status: 0, stderr: "", error: null }))("ok"), { ok: true, reason: null });
  assert.equal(gitRefCheck(() => ({ status: null, stderr: "", error: new Error("spawn failed") }))("ok").reason, "spawn failed");
});
