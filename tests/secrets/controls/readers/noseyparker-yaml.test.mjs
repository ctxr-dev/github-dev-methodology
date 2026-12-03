import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/noseyparker-yaml.mjs";

const PAT = "ghp_" + "x".repeat(36);
const OAUTH = "gho_" + "y".repeat(36);

const NOSEY_PARKER = `rules:

- name: GitHub Personal Access Token
  id: np.github.1
  pattern: '\\b(ghp_[a-zA-Z0-9]{36})\\b'

  categories: [api, secret]

  references:
  - https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github

  examples:
  - 'GITHUB_KEY=${PAT}'
  - "let g:gh_token='${PAT}'"
  - |
      ## git devaloper settings
      ${PAT}


- name: GitHub OAuth Access Token
  id: np.github.2
  pattern: '\\b(gho_[a-zA-Z0-9]{36})\\b'

  categories: [api, secret]

  examples:
  - '    oauth_token: ${OAUTH}'

  negative_examples:
  - 'gho_short'
`;

const TITUS = `rules:
  - name: Airbrake User Key
    id: kingfisher.airbrake.1
    base_score: 45
    pattern: |
      (?xi)
      \\b
      airbrake
      (?:.|[\\n\\r]){0,32}?
      (?P<token>
        [A-Z0-9-]{40}
      )
      \\b
    pattern_requirements:
      min_digits: 2
    min_entropy: 4.0
    confidence: medium
    examples:
      - airbrake secretKey= ${"a1B2c3D4e5" + "F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0"}
    validation:
      type: Http
      content:
        request:
          headers:
            Content-Type: application/json
          response_matcher:
            - report_response: true
            - status:
                - 200
              type: StatusMatch
          url: https://api.airbrake.io/api/v4/projects?key={{ TOKEN }}
  - name: Supabase Project URL
    id: kingfisher.supabase.3
    base_score: 15
    pattern: 
      (?xi)
      \\b
      (
        https:\\/\\/[a-z0-9]{16,32}\\.supabase\\.co
      )
    min_entropy: 0
    examples:
      - 'https://abcdefghijklmnopqrstu.supabase.co'
`;

test("Nosey Parker rules carry id, pattern and every example verbatim", () => {
  const rules = read(NOSEY_PARKER, "github.yml");
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0], {
    id: "np.github.1",
    regex: "\\b(ghp_[a-zA-Z0-9]{36})\\b",
    examples: [`GITHUB_KEY=${PAT}`, `let g:gh_token='${PAT}'`, `## git devaloper settings\n${PAT}\n`],
  });
  assert.deepEqual(rules[1].examples, [`    oauth_token: ${OAUTH}`]);
});

test("negative examples, categories and references are not carried", () => {
  for (const rule of read(NOSEY_PARKER, "github.yml")) {
    assert.deepEqual(Object.keys(rule).sort(), ["examples", "id", "regex"]);
  }
});

test("only a rule that upstream marks noisy is flagged heuristic", () => {
  const text = "rules:\n- id: np.a.1\n  noisy: true\n  pattern: 'ghp_[a-z]{36}'\n- id: np.a.2\n  noisy: false\n  pattern: 'gho_[a-z]{36}'\n- id: np.a.3\n  pattern: 'ghu_[a-z]{36}'\n";
  assert.deepEqual(read(text, "x.yml").map((rule) => rule.heuristic), [true, undefined, undefined]);
});

test("a Titus rule keeps its block pattern unchanged and states its entropy", () => {
  const [rule] = read(TITUS, "airbrake.yml");
  assert.equal(rule.id, "kingfisher.airbrake.1");
  assert.equal(rule.regex, "(?xi)\n\\b\nairbrake\n(?:.|[\\n\\r]){0,32}?\n(?P<token>\n  [A-Z0-9-]{40}\n)\n\\b\n");
  assert.equal(rule.entropy, 4);
  assert.equal(rule.minLength, undefined);
  assert.equal(rule.heuristic, undefined);
});

test("a pattern written over several plain lines folds into one line", () => {
  const rule = read(TITUS, "supabase.yml")[1];
  assert.equal(rule.regex, "(?xi) \\b ( https:\\/\\/[a-z0-9]{16,32}\\.supabase\\.co )");
});

test("an entropy of zero is not a threshold and is not carried", () => {
  assert.equal(read(TITUS, "supabase.yml")[1].entropy, undefined);
});

test("an entry without a usable id or pattern is skipped and the others are kept", () => {
  const text = "rules:\n- name: no pattern\n  id: np.a.1\n- name: no id\n  pattern: 'abc'\n- id: np.a.3\n  pattern: 'ghp_[a-z]{36}'\n  examples: [7, '', 'ok']\n";
  assert.deepEqual(read(text, "x.yml"), [{ id: "np.a.3", regex: "ghp_[a-z]{36}", examples: ["ok"] }]);
});

test("an entry with unsupported syntax is skipped and never fails the file", () => {
  const text = "rules:\n- id: np.a.1\n  pattern: &anchor 'abc[0-9]{3}'\n- id: np.a.2\n  pattern: 'def[0-9]{3}'\n";
  assert.deepEqual(read(text, "x.yml").map((rule) => rule.id), ["np.a.2"]);
});

test("a rule without examples is still read", () => {
  assert.deepEqual(read("rules:\n- id: np.a.1\n  pattern: 'abc[0-9]{3}'\n", "x.yml"), [{ id: "np.a.1", regex: "abc[0-9]{3}" }]);
});

test("a file that is not a rules list throws and names the file", () => {
  assert.throws(() => read("other: 1\n", "bad.yml"), /bad\.yml/);
  assert.throws(() => read("rules:\n  a: 1\n", "bad.yml"), /bad\.yml/);
});
