import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/secretlint-ts.mjs";

const ts = (text) => text.replaceAll("§", "`").replaceAll("@{", "${");
const rulePath = (name) => `packages/@secretlint/core/src/builtin/rules/${name}/index.ts`;

const GITHUB = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
const typeMap = new Map([["ghp", "GitHub personal access tokens"]]);
export const creator: SecretLintRuleCreator<Options> = {
    patterns: [
        {
            // token length should be 40, see https://github.blog/2021
            pattern: /(?<!\p{L})(?<type>ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36}(?![A-Za-z0-9_])/gu,
            keywords: ["ghp_", "gho_", "ghu_", "ghs_", "ghr_"],
            scope: "line",
            report: reportGitHubToken,
        },
        {
            pattern: /(?<!\p{L})(?<type>github_pat)_[A-Za-z0-9_]{82}(?![A-Za-z0-9_])/gu,
            keywords: ["github_pat_"],
            scope: "line",
            report: reportGitHubToken,
        },
        {
            pattern:
                /(?<!\p{L})(?<type>ghs)_[0-9]{1,20}_[A-Za-z0-9_-]{1,1000}\.[A-Za-z0-9_-]{1,10000}(?![A-Za-z0-9_-])/gu,
            keywords: ["ghs_"],
            scope: "line",
            report: reportGitHubToken,
        },
    ],
};`);

const BASICAUTH = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
export const creator: SecretLintRuleCreator<Options> = {
    patterns: [
        {
            // https://developer.mozilla.org/docs/Web/HTTP/Authentication
            pattern:
                /(?<protocol>(?:https?|ftp|ftps)):\/\/(?<user>[-a-zA-Z0-9_]{1,256}):(?<password>[^/\s]{1,256})@[-a-zA-Z0-9%._+~#=]{1,256}\b/g,
            keywords: ["http://", "https://", "ftp://", "ftps://"],
            scope: "line",
            report(match, context) {
                const username = match.groups?.user;
                if (a / 2 > b) { return; }
            },
        },
    ],
};`);

const CONSTANT = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
const CLOUDFLARE_TOKEN_PATTERN = /(?<!\p{L})(?<prefix>cfk|cfut|cfat)_[A-Za-z0-9]{40}[0-9a-f]{8}(?![A-Za-z0-9])/gu;
export const creator: SecretLintRuleCreator<Options> = {
    patterns: [
        {
            pattern: CLOUDFLARE_TOKEN_PATTERN,
            keywords: ["cfk_", "cfut_", "cfat_"],
            scope: "line",
            report(match, context) {},
        },
    ],
};`);

const AWS = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
const AWSAccessKeyIDPattern = /\b(A3T[A-Z0-9]|AKIA|AGPA)[A-Z0-9]{16}\b/g;
const AWSSecretAccessKeyPattern = (() => {
    const AWS = "(?:AWS|aws|Aws)?_?";
    const QUOTE = §["']?§;
    const CONNECT = "\\s*(?::|=>|=)\\s*";
    return new RegExp(
        String.raw§@{QUOTE}@{AWS}(?:SECRET|secret)_?(?:KEY|key)@{QUOTE}@{CONNECT}@{QUOTE}([A-Za-z0-9/\+=]{40})@{QUOTE}\b§,
        "g",
    );
})();
export const creator: SecretLintRuleCreator<Options> = {
    patterns: [
        {
            pattern: AWSAccessKeyIDPattern,
            keywords: [
                { keyword: "A3T", after: "[A-Z0-9]{17,}" },
                ...["AKIA", "AGPA"].map((keyword) => {
                    return { keyword, after: "[A-Z0-9]{16,}" };
                }),
            ],
            scope: "line",
            when: "options.enableIDScanRule",
        },
        {
            pattern: AWSSecretAccessKeyPattern,
            keywords: ["secret_access", "secretaccess"],
            scope: "file",
        },
    ],
};`);

const RUNTIME = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
const PREFIX = "dp\\.st\\.";
export const creator: SecretLintRuleCreator<Options> = {
    patterns: [
        {
            pattern: new RegExp(PREFIX + "[a-z0-9]{40}", "i"),
            keywords: ["dp.st."],
        },
        {
            pattern: §@{PREFIX}[A-Z]{3}§ ? 1 : 2,
            keywords: ["bad"],
        },
        {
            pattern: someRuntimeValue,
            keywords: ["bad"],
        },
        {
            pattern: new RegExp(buildAtRuntime(), "g"),
        },
        {
            pattern: /(?<![\p{L}\p{N}_])dp\.sa\.[A-Za-z0-9]{40,44}(?![\p{L}\p{N}_])/gu,
            keywords: [someFunction(), "dp.sa."],
        },
    ],
};`);

const EMPTY_PATTERNS = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
export const creator: SecretLintRuleCreator<Options> = {
    messages,
    meta: { id: "@secretlint/secretlint-rule-pattern", recommended: false, type: "scanner" },
    patterns: [],
};`);

const NO_PATTERNS = ts(String.raw`import type { SecretLintRuleCreator } from "@secretlint/types";
export const creator: SecretLintRuleCreator<Options> = {
    messages,
    meta: { id: "@secretlint/secretlint-rule-gcp", keywords: ["private_key_id"] },
    create(context) { return { file() {} }; },
};`);

test("reads each regex literal of the patterns array with its flags and numbered ids", () => {
  const rules = read(GITHUB, rulePath("github"));
  assert.equal(rules.length, 3);
  assert.deepEqual(rules.map((rule) => rule.id), ["github-1", "github-2", "github-3"]);
  assert.equal(rules[0].regex, String.raw`(?<!\p{L})(?<type>ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36}(?![A-Za-z0-9_])`);
  assert.equal(rules[0].flags, "gu");
  assert.deepEqual(rules[0].keywords, ["ghp_", "gho_", "ghu_", "ghs_", "ghr_"]);
  assert.equal(rules[2].regex, String.raw`(?<!\p{L})(?<type>ghs)_[0-9]{1,20}_[A-Za-z0-9_-]{1,1000}\.[A-Za-z0-9_-]{1,10000}(?![A-Za-z0-9_-])`);
});

test("a rule never carries invented examples or an entropy", () => {
  for (const rule of read(GITHUB, rulePath("github"))) {
    assert.equal(rule.examples, undefined);
    assert.equal(rule.entropy, undefined);
  }
});

test("slashes inside strings, classes and escapes do not start comments or end the regex", () => {
  const [rule, extra] = read(BASICAUTH, rulePath("basicauth"));
  assert.equal(extra, undefined);
  assert.equal(rule.id, "basicauth");
  assert.equal(rule.flags, "g");
  assert.ok(rule.regex.startsWith(String.raw`(?<protocol>(?:https?|ftp|ftps)):\/\/(?<user>`));
  assert.ok(rule.regex.includes(String.raw`(?<password>[^/\s]{1,256})@`));
  assert.deepEqual(rule.keywords, ["http://", "https://", "ftp://", "ftps://"]);
});

test("an identifier that names a top-level regex constant is resolved", () => {
  const [rule] = read(CONSTANT, rulePath("cloudflare"));
  assert.equal(rule.id, "cloudflare");
  assert.equal(rule.regex, String.raw`(?<!\p{L})(?<prefix>cfk|cfut|cfat)_[A-Za-z0-9]{40}[0-9a-f]{8}(?![A-Za-z0-9])`);
  assert.equal(rule.flags, "gu");
});

test("new RegExp over String.raw templates and string constants inside an arrow function is resolved", () => {
  const rules = read(AWS, rulePath("aws"));
  assert.equal(rules.length, 2);
  assert.equal(rules[0].regex, String.raw`\b(A3T[A-Z0-9]|AKIA|AGPA)[A-Z0-9]{16}\b`);
  assert.deepEqual(rules[0].keywords, ["A3T"]);
  assert.equal(rules[1].regex, String.raw`["']?(?:AWS|aws|Aws)?_?(?:SECRET|secret)_?(?:KEY|key)["']?\s*(?::|=>|=)\s*["']?([A-Za-z0-9/\+=]{40})["']?\b`);
  assert.equal(rules[1].flags, "g");
  assert.deepEqual(rules[1].keywords, ["secret_access", "secretaccess"]);
});

test("string concatenation in new RegExp is resolved and the flags argument is read", () => {
  const [first] = read(RUNTIME, rulePath("doppler"));
  assert.equal(first.regex, String.raw`dp\.st\.[a-z0-9]{40}`);
  assert.equal(first.flags, "i");
  assert.deepEqual(first.keywords, ["dp.st."]);
});

test("an entry whose pattern is not readable is skipped and the others are kept", () => {
  const rules = read(RUNTIME, rulePath("doppler"));
  assert.deepEqual(rules.map((rule) => rule.id), ["doppler-1", "doppler-5"]);
  assert.deepEqual(rules[1].keywords, ["dp.sa."]);
});

test("a rule file with no patterns reads as an empty list", () => {
  assert.deepEqual(read(EMPTY_PATTERNS, rulePath("pattern")), []);
  assert.deepEqual(read(NO_PATTERNS, rulePath("gcp")), []);
});

test("the rule name comes from the directory of the path", () => {
  assert.equal(read(CONSTANT, "x/rules/my-rule/index.ts")[0].id, "my-rule");
  assert.equal(read(CONSTANT, "plain.ts")[0].id, "plain");
});

test("a file that is not a secretlint rule throws", () => {
  assert.throws(() => read('{"rules": []}', rulePath("json")));
  assert.throws(() => read("export const value = 1;", rulePath("other")));
});

test("garbage inside a pattern entry never throws and the good entries survive", () => {
  const broken = ts("import type { SecretLintRuleCreator } from 'x';\nexport const creator = { patterns: [\n{ pattern: /unterminated, keywords: [\"x\"] },\n{ pattern: (()), keywords: 5 },\n{ pattern: /ok[0-9]{4}/ } ] };");
  const rules = read(broken, rulePath("broken"));
  assert.deepEqual(rules.map((rule) => rule.id), ["broken-3"]);
});

test("a patterns array that never closes is not the expected layout and throws", () => {
  assert.throws(() => read("import type { SecretLintRuleCreator } from 'x';\nconst c = { patterns: [ { pattern: /a/ ", rulePath("open")));
});
