import assert from "node:assert/strict";
import { test } from "node:test";
import { NamingError } from "../../plugins/calmer/skills/calmer/scripts/core/naming/errors.mjs";
import { render } from "../../plugins/calmer/skills/calmer/scripts/core/naming/render.mjs";
import { MAX_TEMPLATE_LENGTH, emptyGroups, parseTemplate, tokensIn } from "../../plugins/calmer/skills/calmer/scripts/core/naming/template.mjs";
import { ALL, failure, without } from "./lib/names.mjs";

const OWNER_EXAMPLE = "[<type>/]<key>_<title>_-in-<repo>";

test("an optional group is dropped without a value and leaves no stray slash", () => {
  assert.equal(render("branch", OWNER_EXAMPLE, ALL), "feat/ABC-123_handle-empty-password-at-login_-in-shop");
  assert.equal(render("branch", OWNER_EXAMPLE, without("type")), "ABC-123_handle-empty-password-at-login_-in-shop");
});

test("an escape prints the character", () => {
  assert.equal(render("title", "\\<<key>\\>", { key: "ABC-1" }), "<ABC-1>");
  assert.equal(render("title", "\\[<key>\\] <title>", ALL), "[ABC-123] Handle empty password at login");
  assert.equal(render("body", "\\<\\>\\[\\]\\\\", {}), "<>[]\\");
  assert.equal(render("title", "\\\\<key>", { key: "A-1" }), "\\A-1");
});

test("a backslash before any other character is copied as written", () => {
  assert.equal(render("body", "a\\nb \\* c\\", {}), "a\\nb \\* c\\");
});

test("an unknown name is an error outside the description and the error names it", () => {
  for (const kind of ["branch", "title"]) {
    const error = failure(() => render(kind, "<ticket>-<title>", ALL));
    assert.ok(error instanceof NamingError);
    assert.equal(error.code, "unknown-name");
    assert.match(error.message, /unknown name: ticket/);
    assert.match(error.message, /key, type, scope, title, repo and user/);
  }
  assert.match(failure(() => render("branch", "<KEY>", ALL)).message, /unknown name: KEY/);
  assert.match(failure(() => render("branch", "<kye>-<title>", ALL)).message, /unknown name: kye/);
});

test("in the description a word in angle brackets that is not a name stays as typed", () => {
  const template = "<details><summary>More</summary> a < b <title> <br/></details>";
  assert.equal(render("body", template, ALL), "<details><summary>More</summary> a < b Handle empty password at login <br/></details>");
  assert.equal(render("body", "<unknown:max5> and <key>", ALL), "<unknown:max5> and ABC-123");
  assert.equal(failure(() => render("body", "<title:upper>", ALL)).code, "unknown-transform");
});

test("a missing value outside a group says which value is missing", () => {
  const error = failure(() => render("branch", "<type>/<title>", without("type")));
  assert.equal(error.code, "missing-value");
  assert.equal(error.message, "needs a value for: type");
  assert.equal(failure(() => render("title", "<title>", { title: "   " })).message, "needs a value for: title");
  assert.equal(failure(() => render("title", "<key>", { key: null })).message, "needs a value for: key");
});

test("two free-text tokens may not touch, also across an optional group", () => {
  for (const template of ["<title><scope>", "<repo><user>", "<title><title>", "<title>[<scope>]", "<title>[<key>-]<scope>", "[<user>]<title>"]) {
    const error = failure(() => render("branch", template, ALL));
    assert.equal(error.code, "touching", template);
    assert.match(error.message, /touch/);
  }
  assert.match(failure(() => parseTemplate("<title><scope>", "title")).message, /<title> and <scope> touch/);
  for (const template of ["<title>-<scope>", "<key><title>", "<type><scope>", "<title>[-<scope>]", "<title><key><scope>", "<title>\\<<scope>"]) {
    assert.doesNotThrow(() => parseTemplate(template, "title"), template);
  }
});

test("unbalanced brackets and a name that never closes are errors that point to the escape", () => {
  const cases = { "[<type>/": "unclosed-group", "<type>/]": "stray-close", "<type": "unclosed-name", "a < b": "unclosed-name", "<ti<tle>": "unclosed-name" };
  for (const [template, code] of Object.entries(cases)) {
    const error = failure(() => parseTemplate(template, "branch"));
    assert.equal(error.code, code, template);
    assert.match(error.message, /\\/, template);
  }
  assert.doesNotThrow(() => parseTemplate("\\[<type>/\\]", "branch"));
});

test("a transform is one of lower, hash or max with a number from 1", () => {
  for (const text of ["max", "max0", "max-5", "max4x", "upper", "", "lower:max5", "MAX5", "max1000000"]) {
    const error = failure(() => parseTemplate(`<title:${text}>`, "title"));
    assert.equal(error.code, "unknown-transform", text);
    assert.match(error.message, /lower, hash or max<N>/);
  }
  const transforms = tokensIn(parseTemplate("<title:lower><key:hash><scope:max40>-<repo>", "title")).map((token) => token.transform);
  assert.deepEqual(transforms, [{ kind: "lower" }, { kind: "hash" }, { kind: "max", limit: 40 }, null]);
});

test("a branch or title pattern is one line and a description may run over several", () => {
  assert.equal(failure(() => parseTemplate("<type>\n<title>", "branch")).code, "one-line");
  assert.equal(failure(() => parseTemplate("<type>\r<title>", "title")).code, "one-line");
  assert.equal(render("body", "a <title>\r\nb\rc", { title: "x" }), "a x\nb\nc");
});

test("groups nest and each one is dropped on its own", () => {
  const template = "[<type>[(<scope>)]: ]<title>";
  assert.equal(render("title", template, ALL), "feat(auth): Handle empty password at login");
  assert.equal(render("title", template, without("scope")), "feat: Handle empty password at login");
  assert.equal(render("title", template, without("type")), "Handle empty password at login");
  assert.equal(render("title", "<type>[(<scope>)]: <title>", without("scope")), "feat: Handle empty password at login");
});

test("a group that fills its own line takes its line break with it", () => {
  const template = "What changed: <title>\n[Task: <key>]\nEnd";
  assert.equal(render("body", template, ALL), "What changed: Handle empty password at login\nTask: ABC-123\nEnd");
  assert.equal(render("body", template, without("key")), "What changed: Handle empty password at login\nEnd");
  assert.equal(render("body", "A\n[Task: <key>]", without("key")), "A");
  assert.equal(render("body", "[Task: <key>]\nB", without("key")), "B");
  assert.equal(render("body", "A [Task: <key>]\nB", without("key")), "A \nB");
});

test("a value is never read as pattern text", () => {
  const hostile = { title: "<key>[x]\\<type>", key: "ABC-1" };
  assert.equal(render("title", "<title>", hostile), "<key>[x]\\<type>");
  assert.equal(render("body", "<title> <key>", hostile), "<key>[x]\\<type> ABC-1");
  assert.equal(render("title", "<key>: <title>", { key: "[<title>]", title: "x" }), "[<title>]: x");
});

test("the pattern length and the group depth are bounded", () => {
  assert.equal(failure(() => parseTemplate("a".repeat(MAX_TEMPLATE_LENGTH + 1), "body")).code, "too-long");
  assert.equal(failure(() => parseTemplate(`${"[".repeat(9)}<key>${"]".repeat(9)}`, "branch")).code, "too-deep");
  assert.doesNotThrow(() => parseTemplate(`${"[".repeat(8)}<key>${"]".repeat(8)}`, "branch"));
  assert.doesNotThrow(() => parseTemplate("a".repeat(MAX_TEMPLATE_LENGTH), "body"));
});

test("a group with no name inside is found so a check can warn about it", () => {
  assert.deepEqual(emptyGroups(parseTemplate("- [ ] tested [Task: <key>] [x]", "body")), [" ", "x"]);
  assert.deepEqual(emptyGroups(parseTemplate("[a[<key>]b]", "body")), []);
  assert.deepEqual(emptyGroups(parseTemplate("\\[x\\]", "body")), []);
});

test("a pattern that renders nothing for a name is an error and a description may be empty", () => {
  assert.equal(failure(() => render("title", "[<type>]", without("type"))).code, "empty-name");
  assert.equal(failure(() => render("branch", "[<type>]", without("type"))).code, "empty-name");
  assert.equal(render("body", "[<type>]", without("type")), "");
});
