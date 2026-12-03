import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/kingfisher-yaml.mjs";

const PASSWORD = "Xk9mQ2;" + "vL7pR4wZ8q";

const KINGFISHER = `# SPDX-License-Identifier: Apache-2.0
# Generated from reviewed Kingfisher first-party detector exceptions.
rules:
- name: Database connection string password (double quoted)
  id: kingfisher.connection-string.password.double-quoted
  pattern: |
    (?xi)
    (?:^|[;\\s'"=(])
    (?:server|host|data[\\t\\x20]+source|dsn)[\\t\\x20]*=[\\t\\x20]*
    "([^"\\r\\n]{4,128})"[\\t\\x20]*(?:;|[\\r\\n']|$)
  confidence: medium
  min_entropy: 0
  pattern_requirements:
    ignore_if_contains:
    - \${
    - '#{'
    - '{{'
    - redacted
  examples:
  - Server=db.example.com;User Id=app;Password="${PASSWORD}";
  - Host=db.example.com;Password="weak";
  negative_examples:
  - Password="${PASSWORD}";
  references:
  - https://github.com/mongodb/kingfisher/issues/558
- name: Database JDBC query password
  id: kingfisher.connection-string.password.jdbc-query
  pattern: |
    (?xi)
    \\bjdbc:(?:postgresql|mariadb)://
    (?-i:password)=([^&\\s;\\#'"\\x60{}<>]{4,128})
  confidence: medium
  min_entropy: 3.5
  keywords:
  - jdbc
  - 7
  examples:
  - jdbc:postgresql://db.example.com/app?user=app&password=${PASSWORD}
`;

test("a Kingfisher rule keeps its extended pattern unchanged, with the final line break of a literal block", () => {
  const [rule] = read(KINGFISHER, "kingfisher.yml");
  assert.equal(rule.id, "kingfisher.connection-string.password.double-quoted");
  assert.equal(
    rule.regex,
    "(?xi)\n(?:^|[;\\s'\"=(])\n(?:server|host|data[\\t\\x20]+source|dsn)[\\t\\x20]*=[\\t\\x20]*\n\"([^\"\\r\\n]{4,128})\"[\\t\\x20]*(?:;|[\\r\\n']|$)\n",
  );
});

test("upstream examples are carried and negative examples are not", () => {
  const [rule] = read(KINGFISHER, "kingfisher.yml");
  assert.deepEqual(rule.examples, [`Server=db.example.com;User Id=app;Password="${PASSWORD}";`, 'Host=db.example.com;Password="weak";']);
  assert.equal(JSON.stringify(rule).includes("negative"), false);
});

test("an entropy of zero is dropped and a stated entropy is carried", () => {
  const rules = read(KINGFISHER, "kingfisher.yml");
  assert.equal(rules[0].entropy, undefined);
  assert.equal(rules[1].entropy, 3.5);
});

test("keywords are carried when upstream lists them, keeping only strings", () => {
  const rules = read(KINGFISHER, "kingfisher.yml");
  assert.equal(rules[0].keywords, undefined);
  assert.deepEqual(rules[1].keywords, ["jdbc"]);
});

test("no kingfisher rule is marked heuristic", () => {
  for (const rule of read(KINGFISHER, "kingfisher.yml")) assert.equal(rule.heuristic, undefined);
});

test("a rule without an id or pattern is skipped", () => {
  assert.deepEqual(read("rules:\n- name: a\n  id: kingfisher.a.1\n- name: b\n  pattern: abc\n", "kingfisher.yml"), []);
});

test("a file without a rules list throws", () => {
  assert.throws(() => read("- id: a\n", "kingfisher.yml"), /kingfisher\.yml/);
});
