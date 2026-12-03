import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/credsweeper-yaml.mjs";

const PREFIX = "(?:^|/|[^\\\\0-9A-Za-z+_-]|\\\\[0abfnrtv])";

const CONFIG = `- name: Alibaba Access Key ID
  severity: medium
  confidence: moderate
  type: pattern
  values:
    - ${PREFIX}(?P<value>LTAI[0-9A-Za-z]{12,20})(?![0-9A-Za-z_+-])
  filter_type: GeneralPattern
  min_line_len: 16
  required_substrings:
    - LTAI
  target:
    - code
    - doc

- name: Alibaba Multi
  severity: high
  confidence: moderate
  type: multi
  values:
    - ${PREFIX}(?P<value>LTAI[0-9A-Za-z]{12,20})
    - ${PREFIX}(?P<value>[0-9A-Za-z]{30})
  filter_type:
    - LineSpecificKeyCheck
  min_line_len: 20
  required_substrings:
    - LTAI
  target:
    - code

- name: PEM Private Key
  severity: high
  confidence: strong
  type: pem_key
  values:
    - (?P<value>-----BEGIN(?![^-]*ENCRYPTED)[^-]*PRIVATE[^-]*KEY[^-]*-----)
  min_line_len: 27
  target:
    - code
    - doc

- name: Api
  severity: medium
  confidence: weak
  type: keyword
  values:
    - api(?!tal)
  filter_type: GeneralKeyword
  min_line_len: 11
  required_substrings:
    - api
  use_ml: true
  target:
    - code

- name: SECRET_PAIR
  severity: medium
  confidence: moderate
  type: pattern
  values:
    - (?P<variable>["'\`]?(?i:token|secret|key)["'\`]?)(\\s*)(?P<value>[A-Za-z0-9]{8,80})
  filter_type:
    - ValueAllowlistCheck
  min_line_len: 16
  required_substrings:
    - token
    - secret
    - key
  use_ml: true
  target:
    - doc

- name: UUID
  severity: info
  confidence: weak
  type: pattern
  values:
    - (?P<value>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})
  use_ml: false
  min_line_len: 36
  target:
    - code

- name: ID_PAIR_PASSWD_PAIR
  severity: medium
  confidence: moderate
  type: pattern
  values:
    - (?P<variable>\\w*(?i:password))\\s*?[:=]\\s
    - (?P<variable>(?i:user))\\s*?[ :=]\\s*
  filter_type:
    - ValueAllowlistCheck
  min_line_len: 10
  required_substrings:
    - pass
    - user
  target:
    - code
`;

const byId = (rules) => Object.fromEntries(rules.map((rule) => [rule.id, rule]));

test("pattern and pem_key rules are read with the regex unchanged", () => {
  const rules = byId(read(CONFIG, "config.yaml"));
  assert.equal(rules["Alibaba Access Key ID"].regex, `${PREFIX}(?P<value>LTAI[0-9A-Za-z]{12,20})(?![0-9A-Za-z_+-])`);
  assert.equal(rules["PEM Private Key"].regex, "(?P<value>-----BEGIN(?![^-]*ENCRYPTED)[^-]*PRIVATE[^-]*KEY[^-]*-----)");
});

test("multi rules and keyword rules are skipped because they have no standalone regex", () => {
  const ids = read(CONFIG, "config.yaml").map((rule) => rule.id);
  assert.equal(ids.includes("Alibaba Multi"), false);
  assert.equal(ids.includes("Api"), false);
});

test("required substrings become keywords", () => {
  const rules = byId(read(CONFIG, "config.yaml"));
  assert.deepEqual(rules["Alibaba Access Key ID"].keywords, ["LTAI"]);
  assert.equal(rules["PEM Private Key"].keywords, undefined);
});

test("only a rule with use_ml true is marked heuristic", () => {
  const rules = byId(read(CONFIG, "config.yaml"));
  assert.equal(rules.SECRET_PAIR.heuristic, true);
  assert.equal(rules.UUID.heuristic, undefined);
  assert.equal(rules["Alibaba Access Key ID"].heuristic, undefined);
});

test("a pattern rule with several values yields one rule per value with a numbered id", () => {
  const rules = byId(read(CONFIG, "config.yaml"));
  assert.match(rules.ID_PAIR_PASSWD_PAIR.regex, /password/);
  assert.match(rules["ID_PAIR_PASSWD_PAIR-2"].regex, /\(\?i:user\)/);
  assert.deepEqual(rules["ID_PAIR_PASSWD_PAIR-2"].keywords, ["pass", "user"]);
});

test("credsweeper ships no examples and no entropy, so none are invented", () => {
  for (const rule of read(CONFIG, "config.yaml")) {
    assert.equal(rule.examples, undefined);
    assert.equal(rule.entropy, undefined);
  }
});

test("the read rules are exactly the pattern and pem_key values", () => {
  assert.deepEqual(read(CONFIG, "config.yaml").map((rule) => rule.id), [
    "Alibaba Access Key ID",
    "PEM Private Key",
    "SECRET_PAIR",
    "UUID",
    "ID_PAIR_PASSWD_PAIR",
    "ID_PAIR_PASSWD_PAIR-2",
  ]);
});

test("an entry with unsupported syntax is skipped and the others are kept", () => {
  const text = "- name: Bad\n  type: pattern\n  values:\n    - abc\n  extra: &anchor 1\n- name: Good\n  type: pattern\n  values:\n    - def[0-9]{3}\n";
  assert.deepEqual(read(text, "config.yaml"), [{ id: "Good", regex: "def[0-9]{3}" }]);
});

test("a rule whose values are not strings is skipped", () => {
  assert.deepEqual(read("- name: A\n  type: pattern\n  values: [1, 2]\n- name: B\n  type: pattern\n", "config.yaml"), []);
});

test("a file that is not a rule sequence throws and names the file", () => {
  assert.throws(() => read("rules:\n- name: a\n", "config.yaml"), /config\.yaml/);
});
