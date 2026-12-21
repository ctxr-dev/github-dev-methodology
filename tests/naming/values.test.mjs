import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "../../plugins/calmer/skills/calmer/scripts/core/naming/render.mjs";
import { FREE_TEXT, KINDS, NAMES, cutAtWordEnd } from "../../plugins/calmer/skills/calmer/scripts/core/naming/tokens.mjs";
import { ALL, ALLOWED_BRANCH, failure } from "./lib/names.mjs";
import { staysBounded } from "./lib/scaling.mjs";

test("the six names and the three kinds are fixed and have no aliases", () => {
  assert.deepEqual([...NAMES], ["key", "type", "scope", "title", "repo", "user"]);
  assert.deepEqual([...KINDS], ["branch", "title", "body"]);
  assert.deepEqual([...FREE_TEXT], ["title", "scope", "repo", "user"]);
  for (const alias of ["issue", "ticket", "slug", "summary", "kind", "repo-name", "issue-key", "number"]) {
    assert.equal(failure(() => render("title", `<${alias}>`, ALL)).code, "unknown-name", alias);
  }
});

test("a word end decides the cut", () => {
  assert.equal(render("title", "<title:max10>", { title: "add the login page" }), "add the");
  assert.equal(render("title", "<title:max9>", { title: "add the login page" }), "add the");
  assert.equal(render("title", "<title:max7>", { title: "add the login page" }), "add the");
  assert.equal(render("title", "<title:max3>", { title: "add the login page" }), "add");
  assert.equal(render("title", "<title:max18>", { title: "add the login page" }), "add the login page");
  assert.equal(render("title", "<title:max40>", { title: "add the login page" }), "add the login page");
  assert.equal(render("title", "<title:max4>", { title: "unbelievable stuff" }), "unbe");
});

test("a cut keeps whole characters and never splits a surrogate pair", () => {
  assert.equal(render("title", "<title:max3>", { title: "😀😀😀😀 x" }), "😀😀😀");
  assert.equal(cutAtWordEnd("ab cd", 2, "title"), "ab");
  assert.equal(cutAtWordEnd(" ab", 1, "title"), "");
});

test("a branch title is lowercase ASCII words joined by a dash with the default cut at 60", () => {
  const long = "Handle the empty password case at login when the account is locked and the user has no recovery code";
  const name = render("branch", "<title>", { title: long });
  assert.equal(name, "handle-the-empty-password-case-at-login-when-the-account-is");
  assert.ok(name.length <= 60);
  assert.equal(render("branch", "<title:max20>", { title: long }), "handle-the-empty");
  assert.equal(render("branch", "<title:lower>", { title: long }), name);
  assert.equal(render("branch", "<title:max100>", { title: long }).length > 60, true);
});

test("a branch title folds accents, drops apostrophes and splits at every other mark", () => {
  assert.equal(render("branch", "<title>", { title: "Überprüfung: naïve café résumé" }), "uberprufung-naive-cafe-resume");
  assert.equal(render("branch", "<title>", { title: "Don't break the user's login" }), "dont-break-the-users-login");
  assert.equal(render("branch", "<title>", { title: "C++ and C# on snake_case/camelCase" }), "c-and-c-on-snake-case-camelcase");
  assert.equal(render("branch", "<title>", { title: "  v2.0:  upgrade  " }), "v2-0-upgrade");
});

test("the other branch values are cut to letters, digits, dot, dash and underscore", () => {
  const pattern = "<user>/<type>/<key>_<scope>_<repo>";
  assert.equal(render("branch", pattern, { user: "dana", type: "feat", key: "ABC-123", scope: "api v2", repo: "my_shop.app" }), "dana/feat/ABC-123_api-v2_my_shop.app");
  assert.equal(render("branch", "<scope>", { scope: "api/v2" }), "api-v2");
  assert.equal(render("branch", "<scope>", { scope: "résumé" }), "resume");
  assert.equal(render("branch", "<key>", { key: "ABC-123" }), "ABC-123");
});

test("a branch value never starts or ends with a dot or a dash and never ends in .lock", () => {
  const cases = { ".hidden": "hidden", "-flag": "flag", "--upload-pack=evil": "upload-pack-evil", "a..b": "a.b", "a...b": "a.b", "x.lock": "x", "x.lock.lock": "x", "x.lock.": "x", "end-": "end", "a  b": "a-b", "a - b": "a-b", "a.lockb": "a.lockb" };
  for (const [scope, expected] of Object.entries(cases)) assert.equal(render("branch", "<scope>", { scope }), expected, scope);
});

test("a value that has no ASCII letter left leaves its part empty for the title and has no value elsewhere", () => {
  assert.equal(render("branch", "<type>/<key>-<title>", { type: "feat", key: "ABC-1", title: "日本語のタイトル" }), "feat/ABC-1");
  assert.equal(render("branch", "[<type>/][<key>-]<title:max40>", { type: "feat", title: "Жжж" }), "feat");
  assert.equal(failure(() => render("branch", "<title>", { title: "日本語" })).code, "empty-name");
  const error = failure(() => render("branch", "<scope>/<title>", { scope: "日本", title: "x" }));
  assert.equal(error.code, "missing-value");
  assert.match(error.message, /^needs a value for: scope \(/);
  assert.equal(render("branch", "[<scope>/]<title>", { scope: "日本", title: "x" }), "x");
});

test("a title or a description keeps its capitals, spaces and other scripts", () => {
  assert.equal(render("title", "<type>: <title>", { type: "fix", title: "Fix the Login Page" }), "fix: Fix the Login Page");
  assert.equal(render("title", "<title>", { title: "Исправить вход  в  систему" }), "Исправить вход в систему");
  assert.equal(render("body", "Why: <title>", { title: "Fix\nthe\tLogin" }), "Why: Fix the Login");
});

test("lower and hash change the text before any cut", () => {
  assert.equal(render("title", "<key:lower>", ALL), "abc-123");
  assert.equal(render("title", "<title:lower>", ALL), "handle empty password at login");
  assert.equal(render("title", "<key:hash>", { key: "42" }), "#42");
  assert.equal(render("title", "<key:hash>", { key: "#42" }), "#42");
  assert.equal(render("title", "<key:hash>", ALL), "ABC-123");
  assert.equal(render("body", "Work item: <key:hash>", { key: "7" }), "Work item: #7");
  assert.throws(() => render("branch", "<key:hash>-<title>", { key: "42", title: "fix" }), { code: "hash-on-branch" });
  assert.equal(render("branch", "<key:lower>", ALL), "abc-123");
});

test("a branch cut counts the cut text and a branch key can be cut at a dash", () => {
  assert.equal(render("branch", "<key:max5>", { key: "ABC-123" }), "ABC");
  assert.equal(render("branch", "<repo:max7>", { repo: "my_shop_app" }), "my_shop");
  assert.equal(render("branch", "<repo:max6>", { repo: "my_shop_app" }), "my");
});

test("a very long value is bounded before any text work and the work does not grow with its length", { timeout: 120_000 }, () => {
  const name = render("branch", "<user>/<scope>", { user: "dana", scope: `x${".lock".repeat(100000)}` });
  assert.match(name, ALLOWED_BRANCH);
  assert.ok(Buffer.byteLength(name) <= 244);
  assert.equal(render("branch", "<title>", { title: "word ".repeat(200000) }).length <= 60, true);
  assert.ok(staysBounded((size) => render("branch", "<user>/<scope>", { user: "dana", scope: `x${".lock".repeat(size)}` }), 25000));
  assert.ok(staysBounded((size) => render("branch", "<title>", { title: "word ".repeat(size) }), 50000));
});

test("a value of a number or a missing name is read like text and only own values count", () => {
  assert.equal(render("title", "<key>", { key: 42 }), "42");
  assert.equal(render("title", "[<scope>]<key>", { key: 42, scope: undefined }), "42");
  assert.equal(failure(() => render("title", "<key>", undefined)).message, "needs a value for: key");
  assert.equal(render("title", "[<scope>]<key>", { key: "ABC-1", __proto__: { scope: "x" } }), "ABC-1");
});
