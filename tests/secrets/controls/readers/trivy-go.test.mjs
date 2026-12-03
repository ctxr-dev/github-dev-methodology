import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/trivy-go.mjs";

const PATH = "pkg/fanal/secret/builtin-rules.go";
const START = "([^0-9a-zA-Z_]|^)";
const END = "([^0-9a-zA-Z_]|$)";

const HEAD = [
  "package secret",
  "",
  "const (",
  '\tquote     = `["\']?`',
  '\tstartWord = "([^0-9a-zA-Z_]|^)"',
  '\tendWord   = "([^0-9a-zA-Z_]|$)"',
  ")",
  "",
  "var builtinRules = []Rule{",
].join("\n");

const wrap = (...entries) => `${HEAD}\n${entries.join("\n")}\n}\n`;
const byId = (rules, id) => rules.find((rule) => rule.id === id);

const AWS_ID = [
  "\t{",
  '\t\tID:              "aws-access-key-id",',
  "\t\tCategory:        CategoryAWS,",
  '\t\tSeverity:        "CRITICAL",',
  '\t\tTitle:           "AWS Access Key ID",',
  "\t\tRegex:           MustCompile(`\\b(?P<secret>(A3T[A-Z0-9]|AKIA|AGPA)[A-Z0-9]{16})\\b`),",
  '\t\tSecretGroupName: "secret",',
  '\t\tKeywords:        []string{"AKIA", "AGPA"},',
  "\t\tExcludeBlock: ExcludeBlock{",
  '\t\t\tDescription: "pre-signed",',
  "\t\t\tRegexes: []*Regexp{",
  "\t\t\t\tMustCompile(`AWS [A-Z0-9]{20}:`),",
  "\t\t\t},",
  "\t\t},",
  "\t},",
].join("\n");

const PREFIXED = [
  "\t{",
  '\t\tID:              "github-refresh-token",',
  "\t\tRegex:           MustCompileWithoutWordPrefix(`?P<secret>ghr_[0-9a-zA-Z]{76}`),",
  '\t\tSecretGroupName: "secret",',
  '\t\tKeywords:        []string{"ghr_"},',
  "\t},",
].join("\n");

const BOUNDED = [
  "\t{",
  "\t\t// cf. https://huggingface.co/docs/hub/en/security-tokens",
  '\t\tID:              "hugging-face-access-token",',
  "\t\tRegex:           MustCompileWithBoundaries(`?P<secret>hf_[A-Za-z0-9]{34,40}`),",
  '\t\tKeywords:        []string{"hf_"},',
  "\t},",
].join("\n");

const PLAIN = [
  "\t{",
  '\t\tID:       "shopify-token",',
  "\t\tRegex:    MustCompile(`shp(ss|at|ca|pa)_[a-fA-F0-9]{32}`),",
  '\t\tKeywords: []string{"shpss_", "shpat_", "shpca_", "shppa_"},',
  "\t},",
].join("\n");

const SPRINTF = [
  "\t{",
  '\t\tID:              "aws-secret-access-key",',
  "\t\tRegex:           MustCompile(fmt.Sprintf(`(?i)%s%s(sec(ret)?)?_?key`, quote, aws)),",
  '\t\tKeywords:        []string{"key"},',
  "\t},",
].join("\n");

const PATHED = [
  "\t{",
  '\t\tID:              "maven-settings-password",',
  "\t\tRegex:           MustCompile(`(?i)<\\s*password\\s*>\\s*(?P<secret>[^<\\s{][^<{]+[^<\\s])\\s*<\\s*/\\s*password\\s*>`),",
  "\t\tPath:            MustCompile(`(?i)(^|[/\\\\])settings\\.xml$`),",
  '\t\tKeywords:        []string{"password"},',
  "\t},",
].join("\n");

test("a plain MustCompile regex passes through unchanged with its keywords", () => {
  const rule = byId(read(wrap(PLAIN), PATH), "shopify-token");
  assert.deepEqual(rule, {
    id: "shopify-token",
    regex: "shp(ss|at|ca|pa)_[a-fA-F0-9]{32}",
    keywords: ["shpss_", "shpat_", "shpca_", "shppa_"],
  });
});

test("nested ExcludeBlock regexes are not read as rules or as the entry regex", () => {
  const rules = read(wrap(AWS_ID), PATH);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].regex, "\\b(?P<secret>(A3T[A-Z0-9]|AKIA|AGPA)[A-Z0-9]{16})\\b");
  assert.deepEqual(rules[0].keywords, ["AKIA", "AGPA"]);
});

test("MustCompileWithoutWordPrefix expands to the start word wrapper from the file constant", () => {
  const rule = byId(read(wrap(PREFIXED), PATH), "github-refresh-token");
  assert.equal(rule.regex, `${START}(?P<secret>ghr_[0-9a-zA-Z]{76})`);
});

test("MustCompileWithBoundaries expands to the start and end word wrappers", () => {
  const rule = byId(read(wrap(BOUNDED), PATH), "hugging-face-access-token");
  assert.equal(rule.regex, `${START}(?P<secret>hf_[A-Za-z0-9]{34,40})${END}`);
});

test("a wrapper whose word constant is missing is skipped", () => {
  const text = wrap(PREFIXED, PLAIN).replace(/\tstartWord.*\n/, "");
  assert.deepEqual(read(text, PATH).map((rule) => rule.id), ["shopify-token"]);
});

test("a regex built with fmt.Sprintf is skipped and the other entries stay", () => {
  const ids = read(wrap(PLAIN, SPRINTF, BOUNDED), PATH).map((rule) => rule.id);
  assert.deepEqual(ids, ["shopify-token", "hugging-face-access-token"]);
});

test("the Path restriction is ignored and the Regex is read", () => {
  const rule = byId(read(wrap(PATHED), PATH), "maven-settings-password");
  assert.equal(rule.regex, "(?i)<\\s*password\\s*>\\s*(?P<secret>[^<\\s{][^<{]+[^<\\s])\\s*<\\s*/\\s*password\\s*>");
});

test("a multi-line Keywords list is read", () => {
  const entry = ["\t{", '\t\tID: "multi",', "\t\tRegex: MustCompile(`abc_[0-9]{8}`),", "\t\tKeywords: []string{", '\t\t\t"abc_",', '\t\t\t"abd_",', "\t\t},", "\t},"].join("\n");
  assert.deepEqual(byId(read(wrap(entry), PATH), "multi").keywords, ["abc_", "abd_"]);
});

test("an entry without Keywords carries no keywords key", () => {
  const entry = ["\t{", '\t\tID: "bare",', "\t\tRegex: MustCompile(`abc_[0-9]{8}`),", "\t},"].join("\n");
  assert.deepEqual(read(wrap(entry), PATH), [{ id: "bare", regex: "abc_[0-9]{8}" }]);
});

test("an interpreted string regex is unescaped and concatenated literals are joined", () => {
  const entry = ["\t{", '\t\tID: "joined",', '\t\tRegex: MustCompile("abc\\\\d{4}" + `_[a-z]+` + "\\"x"),', "\t},"].join("\n");
  assert.equal(byId(read(wrap(entry), PATH), "joined").regex, 'abc\\d{4}_[a-z]+"x');
});

test("an interpreted string with an invalid escape is skipped", () => {
  const entry = ["\t{", '\t\tID: "bad",', '\t\tRegex: MustCompile("abc\\q"),', "\t},"].join("\n");
  assert.deepEqual(read(wrap(entry, PLAIN), PATH).map((rule) => rule.id), ["shopify-token"]);
});

test("an entry mentioned only in comments or strings is not read", () => {
  const text = wrap('\t// ID: "ghost", Regex: MustCompile(`ghost`)', PLAIN, '\t/* ID: "ghost2" */');
  assert.deepEqual(read(text, PATH).map((rule) => rule.id), ["shopify-token"]);
});

test("an entry with an ID and no Regex is skipped", () => {
  const entry = ["\t{", '\t\tID: "allow-only",', '\t\tTitle: "x",', "\t},"].join("\n");
  assert.deepEqual(read(wrap(entry, PLAIN), PATH).map((rule) => rule.id), ["shopify-token"]);
});

test("text that is not a Go file with builtinRules throws", () => {
  assert.throws(() => read("- id: abc\n  regex: x\n", PATH));
  assert.throws(() => read("package secret\n\nvar other = 1\n", PATH));
});

test("an empty input throws", () => {
  assert.throws(() => read("", PATH));
});

test("a nested AllowRules entry with its own ID and Regex is not a rule", () => {
  const entry = [
    "\t{",
    '\t\tID: "outer",',
    "\t\tRegex: MustCompile(`ghs_[0-9a-zA-Z]{36}`),",
    "\t\tAllowRules: AllowRules{",
    "\t\t\t{",
    '\t\t\t\tID: "inner-allow",',
    "\t\t\t\tRegex: MustCompile(`^ghs_`),",
    "\t\t\t},",
    "\t\t},",
    '\t\tKeywords: []string{"ghs_"},',
    "\t},",
  ].join("\n");
  assert.deepEqual(read(wrap(entry), PATH), [{ id: "outer", regex: "ghs_[0-9a-zA-Z]{36}", keywords: ["ghs_"] }]);
});

test("brace blocks outside the rule list are not read", () => {
  const text = `${wrap(PLAIN)}\nfunc GetBuiltinRules() []Rule {\n\treturn builtinRules\n}\n`;
  assert.deepEqual(read(text, PATH).map((rule) => rule.id), ["shopify-token"]);
});
