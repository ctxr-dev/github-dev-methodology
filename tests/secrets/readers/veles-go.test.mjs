import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { read } from "../../tools/secrets/readers/veles-go.mjs";

const ROOT = "/tmp/gdm-secrets-research/up/veles";
const DETECTOR = "veles/secrets/anthropicapikey/detector.go";
const idsOf = (rules) => rules.map((rule) => rule.id);

const source = (...lines) => ["package demo", "", ...lines, ""].join("\n");

test("a package level var is read with an id from the path and the variable name", () => {
  const text = source("var keyRe = regexp.MustCompile(`sk-ant-[a-zA-Z0-9]+-[A-Za-z0-9_-]+`)");
  assert.deepEqual(read(text, DETECTOR), [{ id: "anthropicapikey/detector/keyRe", regex: "sk-ant-[a-zA-Z0-9]+-[A-Za-z0-9_-]+" }]);
});

test("a var block reads every entry in order", () => {
  const text = source(
    "var (",
    "\taccessIDPattern = regexp.MustCompile(`\\b(AKIA[A-Z0-9]{16}|ASIA[A-Z0-9]{16})\\b`)",
    "\tsecretPattern   = regexp.MustCompile(`\\b[A-Za-z0-9+/]{40}\\b`)",
    ")",
  );
  const rules = read(text, "veles/secrets/awsaccesskey/detector.go");
  assert.deepEqual(idsOf(rules), ["awsaccesskey/detector/accessIDPattern", "awsaccesskey/detector/secretPattern"]);
  assert.equal(rules[1].regex, "\\b[A-Za-z0-9+/]{40}\\b");
});

test("a nested package directory stays in the id", () => {
  const text = source("var (", "\turlPattern = regexp.MustCompile(`\\bhttps://[^:\\s]+@bitbucket\\.org/[^\\s]+\\.git\\b`)", ")");
  assert.deepEqual(idsOf(read(text, "veles/secrets/gitbasicauth/bitbucket/detector.go")), ["gitbasicauth/bitbucket/detector/urlPattern"]);
});

test("a path without the secrets directory keeps the whole path", () => {
  const text = source("var keyRe = regexp.MustCompile(`abc_[0-9]{8}`)");
  assert.deepEqual(idsOf(read(text, "other/place.go")), ["other/place/keyRe"]);
});

test("a multi-line call with concatenated raw strings and interleaved comments is joined", () => {
  const text = source(
    "var (",
    "\tbasicAuthPattern = regexp.MustCompile(",
    "\t\t`(?is)` +",
    "\t\t\t`\\bAuthorization` +",
    "\t\t\t// Delimiters (handles HTTP/flat formats)",
    "\t\t\t`[\"'\\s=:]{0,10}` +",
    "\t\t\t`Basic\\s+([A-Za-z0-9+/=]{8,})`,",
    "\t)",
    ")",
  );
  const [rule] = read(text, "veles/secrets/http/basicauth.go");
  assert.equal(rule.id, "http/basicauth/basicAuthPattern");
  assert.equal(rule.regex, "(?is)\\bAuthorization[\"'\\s=:]{0,10}Basic\\s+([A-Za-z0-9+/=]{8,})");
});

test("an interpreted string is unescaped", () => {
  const text = source('var keyRe = regexp.MustCompile("abc\\\\d{4}\\t\\"x\\x41\\u00e9")');
  assert.equal(read(text, DETECTOR)[0].regex, 'abc\\d{4}\t"xA\u00e9');
});

test("raw and interpreted strings can be concatenated", () => {
  const text = source('var keyRe = regexp.MustCompile(`abc_` + "[0-9]{8}")');
  assert.equal(read(text, DETECTOR)[0].regex, "abc_[0-9]{8}");
});

test("an interpreted string with an invalid escape is skipped", () => {
  const text = source('var badRe = regexp.MustCompile("abc\\q")', "var goodRe = regexp.MustCompile(`abc_[0-9]{8}`)");
  assert.deepEqual(idsOf(read(text, DETECTOR)), ["anthropicapikey/detector/goodRe"]);
});

test("an argument that is not a literal is skipped", () => {
  const text = source(
    "const pattern = `abc_[0-9]{8}`",
    "var fromConst = regexp.MustCompile(pattern)",
    'var sprintf = regexp.MustCompile(fmt.Sprintf(`%s_[0-9]{8}`, "abc"))',
    "var mixed = regexp.MustCompile(`abc_` + suffix)",
    "var good = regexp.MustCompile(`def_[0-9]{8}`)",
  );
  assert.deepEqual(idsOf(read(text, DETECTOR)), ["anthropicapikey/detector/good"]);
});

test("a call inside a comment or a string is ignored", () => {
  const text = source(
    "// var ghost = regexp.MustCompile(`ghost_[0-9]{8}`)",
    "/* var ghost2 = regexp.MustCompile(`ghost_[0-9]{8}`) */",
    'var note = "regexp.MustCompile(`ghost_[0-9]{8}`)"',
    "var raw = `regexp.MustCompile(` + \"x\" + `)`",
    "var good = regexp.MustCompile(`def_[0-9]{8}`)",
  );
  assert.deepEqual(idsOf(read(text, DETECTOR)), ["anthropicapikey/detector/good"]);
});

test("a struct field key names the rule", () => {
  const text = source("var cases = []struct{ re *regexp.Regexp }{", "\t{", "\t\tre:             regexp.MustCompile(`(?im)^((?:Set-)?Cookie): ([^\\r\\n]+)`),", "\t},", "}");
  assert.deepEqual(read(text, "veles/secrets/http/cookie.go"), [{ id: "http/cookie/re", regex: "(?im)^((?:Set-)?Cookie): ([^\\r\\n]+)" }]);
});

test("a call inside a function body is read by its local name", () => {
  const text = source("func scan() {", "\tre := regexp.MustCompile(`abc_[0-9]{8}`)", "\t_ = re", "}");
  assert.deepEqual(idsOf(read(text, DETECTOR)), ["anthropicapikey/detector/re"]);
});

test("an unnamed call gets its call position and repeated names get a suffix", () => {
  const text = source(
    "var patterns = []*regexp.Regexp{",
    "\tregexp.MustCompile(`abc_[0-9]{8}`),",
    "\tregexp.MustCompile(`def_[0-9]{8}`),",
    "}",
    "func a() { re := regexp.MustCompile(`ghi_[0-9]{8}`) }",
    "func b() { re := regexp.MustCompile(`jkl_[0-9]{8}`) }",
  );
  assert.deepEqual(idsOf(read(text, DETECTOR)), [
    "anthropicapikey/detector/regexp-1",
    "anthropicapikey/detector/regexp-2",
    "anthropicapikey/detector/re",
    "anthropicapikey/detector/re-2",
  ]);
});

test("a Windows line ending file reads the same as a Unix one", () => {
  const text = source("var keyRe = regexp.MustCompile(", "\t`abc_` +", "\t\t`[0-9]{8}`,", ")").replaceAll("\n", "\r\n");
  assert.equal(read(text, DETECTOR)[0].regex, "abc_[0-9]{8}");
});

test("a Go file with no regexp call reads as an empty list", () => {
  assert.deepEqual(read(source("type Key struct{ Value string }"), DETECTOR), []);
});

test("text that is not Go throws", () => {
  assert.throws(() => read("- id: abc\n  regex: x\n", DETECTOR));
  assert.throws(() => read("", DETECTOR));
  assert.throws(() => read("[rules]\nid = 'x'\n", DETECTOR));
});

const files = existsSync(ROOT) ? readdirSync(ROOT, { recursive: true }).filter((name) => name.endsWith(".go")).sort().map((name) => `${ROOT}/${name}`) : [];

test("the cached upstream files read 129 regexp.MustCompile calls with unique ids", { skip: files.length === 0 && `missing ${ROOT}` }, () => {
  const all = files.flatMap((file) => read(readFileSync(file, "utf8"), file.slice(ROOT.length + 1)));
  assert.equal(all.length, 129);
  assert.equal(new Set(all.map((rule) => rule.id)).size, 129);
  assert.equal(all.find((rule) => rule.id === "anthropicapikey/detector/keyRe").regex, "sk-ant-[a-zA-Z0-9]+-[A-Za-z0-9_-]+");
  assert.equal(all.find((rule) => rule.id === "http/basicauth/basicAuthPattern").regex.startsWith("(?is)\\bAuthorization"), true);
});

test("each cached upstream file with a call reads without throwing", { skip: files.length === 0 && `missing ${ROOT}` }, () => {
  for (const file of files) {
    assert.doesNotThrow(() => read(readFileSync(file, "utf8"), file.slice(ROOT.length + 1)), file);
  }
});
